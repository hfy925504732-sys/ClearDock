using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

internal static class SmtcWatch
{
	static GlobalSystemMediaTransportControlsSessionManager mgr;
	static string lastSig = "";
	static string lastTrack = "";
	static string lastThumb = "";
	static long lastEmit = 0L;
	static string[] ignore = new string[0];
	static int thumbTries = 0;
	static volatile bool started = false;

	public static void Start(string[] ignoreList)
	{
		if (ignoreList != null) ignore = ignoreList;
		if (started) return;
		started = true;
		var th = new Thread(Run) { IsBackground = true, Name = "smtc-watch" };
		th.Start();
	}

	public static object SetIgnore(string[] ignoreList)
	{
		ignore = ignoreList ?? new string[0];
		lastSig = "";
		return true;
	}

	static void Run()
	{
		for (int attempt = 0; attempt < 5 && mgr == null; attempt++)
		{
			try { mgr = LiveWatch.Await(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), 5000); }
			catch { mgr = null; }
			if (mgr == null) Thread.Sleep(2000);
		}
		if (mgr == null) return;
		while (true)
		{
			Poll();
			Thread.Sleep(450);
		}
	}

	static bool IsOwn(string id)
	{
		if (string.IsNullOrEmpty(id)) return false;
		foreach (string b in ignore)
			if (string.Equals(id, b, StringComparison.OrdinalIgnoreCase)) return true;
		return false;
	}

	static GlobalSystemMediaTransportControlsSession Pick()
	{
		if (mgr == null) return null;
		try
		{
			var list = mgr.GetSessions().Where(x =>
			{
				try { return !IsOwn(x.SourceAppUserModelId); } catch { return true; }
			}).ToList();
			foreach (var item in list)
			{
				try { if (item.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing) return item; } catch { }
			}
			var cur = mgr.GetCurrentSession();
			if (cur != null)
			{
				try { if (IsOwn(cur.SourceAppUserModelId)) cur = null; } catch { }
			}
			return cur ?? list.FirstOrDefault();
		}
		catch { return null; }
	}

	static T Wait<T>(IAsyncOperation<T> op, int ms)
	{
		return LiveWatch.Await(op, ms);
	}

	static string ReadThumb(GlobalSystemMediaTransportControlsSessionMediaProperties props)
	{
		try
		{
			if (props.Thumbnail == null) return "";
			using (var stream = Wait(props.Thumbnail.OpenReadAsync(), 2500))
			{
				if (stream.Size > 8388608) return "";
				bool unknown = stream.Size == 0;
				var ms = new MemoryStream();
				uint rem = (uint)(unknown ? 8388608u : stream.Size);
				while (rem != 0)
				{
					var buf = new Windows.Storage.Streams.Buffer(Math.Min(rem, 262144u));
					IBuffer res = LiveWatch.AwaitProgress(stream.ReadAsync(buf, buf.Capacity, InputStreamOptions.None), 2500);
					if (res.Length == 0) break;
					byte[] arr = new byte[res.Length];
					DataReader.FromBuffer(res).ReadBytes(arr);
					ms.Write(arr, 0, arr.Length);
					rem -= res.Length;
				}
				byte[] bytes = ms.ToArray();
				if (bytes.Length == 0) return "";
				string mime = "image/png";
				if (bytes.Length > 2 && bytes[0] == 255 && bytes[1] == 216) mime = "image/jpeg";
				else if (bytes.Length > 3 && bytes[0] == 71 && bytes[1] == 73) mime = "image/gif";
				else if (bytes.Length > 11 && bytes[8] == 87 && bytes[9] == 69) mime = "image/webp";
				else if (bytes.Length > 1 && bytes[0] == 66 && bytes[1] == 77) mime = "image/bmp";
				return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
			}
		}
		catch { return ""; }
	}

	static void Poll()
	{
		var s = Pick();
		if (s == null)
		{
			if (lastSig != "none")
			{
				lastSig = "none";
				lastTrack = "";
				Program.Send(new Dictionary<string, object> {
					{ "ev", "smtc" },
					{ "d", new Dictionary<string, object> { { "session", false } } }
				});
			}
			return;
		}
		try
		{
			var props = Wait(s.TryGetMediaPropertiesAsync(), 3000);
			var pb = s.GetPlaybackInfo();
			var tl = s.GetTimelineProperties();
			var ctl = pb.Controls;
			string title = props.Title ?? "";
			string artist = props.Artist ?? "";
			string album = props.AlbumTitle ?? "";
			if (string.IsNullOrEmpty(artist)) artist = props.AlbumArtist ?? "";
			bool playing = pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
			double dur = Math.Max(0.0, (tl.EndTime - tl.StartTime).TotalSeconds);
			double pos = Math.Max(0.0, (tl.Position - tl.StartTime).TotalSeconds);
			long posAt = tl.LastUpdatedTime.ToUnixTimeMilliseconds();
			string trackKey = (s.SourceAppUserModelId ?? "") + "|" + title + "|" + artist;
			bool changed = trackKey != lastTrack;
			string thumb = null;
			if (changed)
			{
				thumb = (lastThumb = ReadThumb(props));
				lastTrack = trackKey;
				thumbTries = 0;
			}
			else if (lastThumb == "" && props.Thumbnail != null && thumbTries++ < 20)
			{
				thumb = ReadThumb(props);
				if (thumb != "") lastThumb = thumb; else thumb = null;
			}
			string sig = trackKey + "|" + playing + "|" + Math.Round(pos) + "|" + Math.Round(dur) + "|" + posAt + "|" + ctl.IsPlayEnabled + ctl.IsPauseEnabled + ctl.IsNextEnabled + ctl.IsPreviousEnabled;
			long nowTick = Environment.TickCount;
			if (sig != lastSig || thumb != null || nowTick - lastEmit >= 5000)
			{
				lastSig = sig;
				lastEmit = nowTick;
				var d = new Dictionary<string, object> {
					{ "session", true },
					{ "source", s.SourceAppUserModelId ?? "" },
					{ "title", title },
					{ "artist", artist },
					{ "album", album },
					{ "pos", pos },
					{ "dur", dur },
					{ "posAt", posAt },
					{ "now", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() },
					{ "playing", playing },
					{ "canPlay", ctl.IsPlayEnabled },
					{ "canPause", ctl.IsPauseEnabled },
					{ "canNext", ctl.IsNextEnabled },
					{ "canPrev", ctl.IsPreviousEnabled },
					{ "canSeek", ctl.IsPlaybackPositionEnabled },
					{ "trackChanged", changed },
					{ "thumb", thumb }
				};
				Program.Send(new Dictionary<string, object> { { "ev", "smtc" }, { "d", d } });
			}
		}
		catch { }
	}

	public static object Cmd(string action, double seekMs)
	{
		var s = Pick();
		if (s == null) return false;
		try
		{
			switch ((action ?? "").ToLowerInvariant())
			{
				case "play": LiveWatch.Await(s.TryPlayAsync(), 1500); break;
				case "pause": LiveWatch.Await(s.TryPauseAsync(), 1500); break;
				case "toggle": LiveWatch.Await(s.TryTogglePlayPauseAsync(), 1500); break;
				case "next": LiveWatch.Await(s.TrySkipNextAsync(), 1500); break;
				case "prev": LiveWatch.Await(s.TrySkipPreviousAsync(), 1500); break;
				case "seek":
					var tl = s.GetTimelineProperties();
					LiveWatch.Await(s.TryChangePlaybackPositionAsync((tl.StartTime + TimeSpan.FromMilliseconds(seekMs)).Ticks), 1500);
					break;
			}
			lastSig = "";
			Poll();
			return true;
		}
		catch { return false; }
	}
}
