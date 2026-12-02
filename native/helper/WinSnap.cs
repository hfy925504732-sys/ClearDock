using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

internal static class WinSnap
{
	public static volatile bool On = true;

	private static readonly Dictionary<long, N.RECT> LastRect = new Dictionary<long, N.RECT>();

	private static readonly Dictionary<long, int> SnappedAt = new Dictionary<long, int>();

	private static readonly Dictionary<long, int> SentHash = new Dictionary<long, int>();

	public const int Width = 760;

	public static bool Cached(IntPtr h, out N.RECT r)
	{
		lock (LastRect)
		{
			return LastRect.TryGetValue(h.ToInt64(), out r);
		}
	}

	public static void NoteRect(IntPtr h)
	{
		N.RECT r;
		if (N.IsIconic(h) || !N.IsWindowVisible(h) || N.DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(N.RECT))) != 0 || r.W < 60 || r.H < 60)
		{
			return;
		}
		lock (LastRect)
		{
			if (LastRect.Count > 600)
			{
				LastRect.Clear();
			}
			LastRect[h.ToInt64()] = r;
		}
	}

	private static bool Wanted(IntPtr h)
	{
		if (h == IntPtr.Zero || !N.IsWindow(h) || N.IsIconic(h) || !Apps.IsAltTab(h))
		{
			return false;
		}
		uint num = N.Pid(h);
		if (num == Apps.ParentPid || num == (uint)Process.GetCurrentProcess().Id)
		{
			return false;
		}
		string text = N.Class(h);
		if (text == "CabinetWClass" || text == "ExploreWClass")
		{
			return false;
		}
		return true;
	}

	public static Dictionary<string, object> SnapNow(IntPtr h)
	{
		string why;
		string text = Folders.SnapOne(h, 760, out why);
		NoteRect(h);
		if (text.Length > 0)
		{
			lock (SnappedAt)
			{
				SnappedAt[h.ToInt64()] = Environment.TickCount;
				SentHash[h.ToInt64()] = text.GetHashCode();
			}
		}
		return new Dictionary<string, object>
		{
			{
				"h",
				h.ToInt64()
			},
			{ "u", text },
			{ "why", why }
		};
	}

	public static void Loop(Action<Dictionary<string, object>> send)
	{
		IntPtr intPtr = IntPtr.Zero;
		int tickCount = Environment.TickCount;
		while (true)
		{
			try
			{
				IntPtr foregroundWindow = N.GetForegroundWindow();
				if (foregroundWindow != intPtr)
				{
					if (On && !ShellOps.FsActive && Wanted(intPtr))
					{
						Snap(intPtr, send);
					}
					intPtr = foregroundWindow;
					tickCount = Environment.TickCount;
				}
				if (Wanted(foregroundWindow))
				{
					NoteRect(foregroundWindow);
					bool flag;
					int value;
					lock (SnappedAt)
					{
						flag = SnappedAt.TryGetValue(foregroundWindow.ToInt64(), out value);
					}
					int tickCount2 = Environment.TickCount;
					if (On && !ShellOps.FsActive && tickCount2 - tickCount > 350 && (!flag || tickCount2 - value > 1600))
					{
						Snap(foregroundWindow, send);
					}
				}
			}
			catch
			{
			}
			Thread.Sleep(120);
		}
	}

	private static void Snap(IntPtr h, Action<Dictionary<string, object>> send)
	{
		string why;
		string text = Folders.SnapOne(h, 760, out why);
		long num = h.ToInt64();
		lock (SnappedAt)
		{
			SnappedAt[num] = Environment.TickCount;
			if (SnappedAt.Count > 600)
			{
				SnappedAt.Clear();
				SentHash.Clear();
			}
			if (text.Length == 0)
			{
				return;
			}
			int hashCode = text.GetHashCode();
			int value;
			if (SentHash.TryGetValue(num, out value) && value == hashCode)
			{
				return;
			}
			SentHash[num] = hashCode;
		}
		N.RECT r;
		Cached(h, out r);
		send(new Dictionary<string, object>
		{
			{ "h", num },
			{
				"pid",
				N.Pid(h)
			},
			{ "u", text },
			{ "x", r.L },
			{ "y", r.T },
			{ "w", r.W },
			{ "hgt", r.H }
		});
	}
}
