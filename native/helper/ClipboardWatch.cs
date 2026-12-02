using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

internal static class ClipboardWatch
{
	static volatile bool started = false;
	static long suppressUntilUtcTicks = 0;

	public static void Start()
	{
		if (started) return;
		started = true;
		var th = new Thread(Run) { IsBackground = true, Name = "clipboard-watch" };
		th.SetApartmentState(ApartmentState.STA);
		th.Start();
	}

	public static object WriteImage(string path)
	{
		try
		{
			if (String.IsNullOrWhiteSpace(path) || !File.Exists(path))
				return new Dictionary<string, object> { { "ok", false }, { "error", "file-not-found" } };
			string fullPath = Path.GetFullPath(path);
			byte[] rawBytes = File.ReadAllBytes(fullPath);
			if (rawBytes == null || rawBytes.Length == 0)
				return new Dictionary<string, object> { { "ok", false }, { "error", "empty-file" } };

			bool ok = false;
			string err = null;
			var th = new Thread(delegate()
			{
				try
				{
					Bitmap bmp = null;
					byte[] pngBytes = null;
					using (var srcMs = new MemoryStream(rawBytes))
					using (var img = Image.FromStream(srcMs))
					{
						bmp = new Bitmap(img.Width, img.Height, PixelFormat.Format32bppArgb);
						using (var g = Graphics.FromImage(bmp))
						{
							g.DrawImage(img, 0, 0, img.Width, img.Height);
						}
						using (var pngMs = new MemoryStream())
						{
							bmp.Save(pngMs, ImageFormat.Png);
							pngBytes = pngMs.ToArray();
						}
					}

					Interlocked.Exchange(ref suppressUntilUtcTicks, DateTime.UtcNow.AddMilliseconds(900).Ticks);
					for (int attempt = 0; attempt < 4; attempt++)
					{
						try
						{
							var data = new DataObject();
							data.SetData(DataFormats.Bitmap, true, bmp);
							data.SetData("PNG", false, new MemoryStream(pngBytes));
							var files = new StringCollection();
							files.Add(fullPath);
							data.SetFileDropList(files);
							Clipboard.SetDataObject(data, true);
							ok = true;
							err = null;
							break;
						}
						catch (Exception ex)
						{
							err = ex.Message;
							Thread.Sleep(60);
						}
					}
					if (!ok && bmp != null) bmp.Dispose();
				}
				catch (Exception ex)
				{
					err = ex.Message;
				}
			});
			th.SetApartmentState(ApartmentState.STA);
			th.IsBackground = true;
			th.Start();
			if (!th.Join(3000))
				return new Dictionary<string, object> { { "ok", false }, { "error", "sta-timeout" } };
			return new Dictionary<string, object> { { "ok", ok }, { "error", err ?? "" } };
		}
		catch (Exception ex)
		{
			return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } };
		}
	}

	static void Run()
	{
		try
		{
			Application.Run(new ListenerForm());
		}
		catch { }
	}

	sealed class ListenerForm : Form
	{
		const int WM_CLIPBOARDUPDATE = 0x031D;
		[DllImport("user32.dll", SetLastError = true)] static extern bool AddClipboardFormatListener(IntPtr hwnd);
		[DllImport("user32.dll")] static extern bool RemoveClipboardFormatListener(IntPtr hwnd);

		internal ListenerForm()
		{
			ShowInTaskbar = false;
			FormBorderStyle = FormBorderStyle.None;
			WindowState = FormWindowState.Minimized;
			Opacity = 0;
			Load += delegate { Hide(); AddClipboardFormatListener(Handle); };
		}

		protected override void WndProc(ref Message m)
		{
			if (m.Msg == WM_CLIPBOARDUPDATE) Publish();
			base.WndProc(ref m);
		}

		protected override void OnFormClosed(FormClosedEventArgs e)
		{
			try { RemoveClipboardFormatListener(Handle); } catch { }
			base.OnFormClosed(e);
		}

		static void Publish()
		{
			try
			{
				if (DateTime.UtcNow.Ticks < Interlocked.Read(ref suppressUntilUtcTicks)) return;
				IDataObject data = Clipboard.GetDataObject();
				if (data == null) return;
				string text = null, image = null, kind = null;
				if (data.GetDataPresent(DataFormats.UnicodeText) || data.GetDataPresent(DataFormats.Text))
				{
					object raw = data.GetData(DataFormats.UnicodeText) ?? data.GetData(DataFormats.Text);
					text = raw == null ? "" : Convert.ToString(raw);
					if (!String.IsNullOrWhiteSpace(text))
						kind = Uri.IsWellFormedUriString(text.Trim(), UriKind.Absolute) ? "link" : "text";
				}
				// 优先兼容各种截图工具/微信/浏览器复制的图片（PNG 流 / CF_DIB / Clipboard.GetImage）
				Image bmp = null;
				try
				{
					if (data.GetDataPresent("PNG"))
					{
						var ms = data.GetData("PNG") as MemoryStream;
						if (ms != null && ms.Length > 0) bmp = Image.FromStream(ms);
					}
					if (bmp == null && Clipboard.ContainsImage()) bmp = Clipboard.GetImage();
					if (bmp == null && data.GetDataPresent(DataFormats.Bitmap)) bmp = data.GetData(DataFormats.Bitmap) as Image;
				}
				catch { bmp = null; }
				if (bmp != null)
				{
					using (bmp)
					{
						double scale = Math.Min(1.0, 1440.0 / Math.Max(bmp.Width, bmp.Height));
						using (var scaled = new Bitmap(bmp, new Size(Math.Max(1, (int)(bmp.Width * scale)), Math.Max(1, (int)(bmp.Height * scale)))))
						using (var stream = new MemoryStream())
						{
							scaled.Save(stream, ImageFormat.Png);
							if (stream.Length <= 16 * 1024 * 1024) image = Convert.ToBase64String(stream.ToArray());
						}
					}
					if (image != null) kind = "image";
				}
				if (kind == null) return;
				Program.Send(new Dictionary<string, object> {
					{ "ev", "clipboard" },
					{ "d", new Dictionary<string, object> {
						{ "kind", kind },
						{ "text", text ?? "" },
						{ "image", image ?? "" },
						{ "at", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }
					} }
				});
			}
			catch { }
		}
	}
}
