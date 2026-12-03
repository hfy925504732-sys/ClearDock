using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class NativeOps
{
	const uint SHGFI_SYSICONINDEX = 0x00004000;
	const uint SHGFI_PIDL = 0x00000008;
	const int SHIL_JUMBO = 4;
	static readonly Guid IID_IImageList = new Guid("46EB5926-582E-4017-9FDF-E8998DAA0950");

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct SHFILEINFO
	{
		public IntPtr hIcon;
		public int iIcon;
		public uint dwAttributes;
		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szDisplayName;
		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string szTypeName;
	}

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	static extern IntPtr SHGetFileInfo(string path, uint attrs, out SHFILEINFO info, uint size, uint flags);
	[DllImport("shell32.dll", EntryPoint = "SHGetFileInfoW", CharSet = CharSet.Unicode)]
	static extern IntPtr SHGetFileInfo(IntPtr pidl, uint attrs, out SHFILEINFO info, uint size, uint flags);
	[DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
	static extern int SHParseDisplayName(string name, IntPtr bindCtx, out IntPtr pidl, uint sfgaoIn, out uint sfgaoOut);
	[DllImport("shell32.dll", PreserveSig = true)] static extern int SHGetImageList(int list, ref Guid iid, out IntPtr imageList);
	[DllImport("shell32.dll")] static extern void ILFree(IntPtr pidl);
	[DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);
	[DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
	[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
	[DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint threadId);
	[DllImport("user32.dll")] static extern short GetKeyState(int key);
	[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
	[DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder className, int maxCount);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string className, string windowName);
	[DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
	[DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);
	[DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr hdc, int x, int y);
	[DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
	[DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
	[DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")] static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
	[DllImport("user32.dll", EntryPoint = "SetWindowLongPtr")] static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
	[DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
	[DllImport("user32.dll", CharSet = CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO mi);
	[DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extraInfo);
	[DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
	[DllImport("user32.dll")] static extern bool GetCursorPos(out POINT pt);
	[DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT pt);
	[DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
	[DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT lpRect);
	[DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
	[DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hWndParent, EnumWinCb lpEnumFunc, IntPtr lParam);

	const uint GA_ROOT = 2;
	const uint PW_RENDERFULLCONTENT = 2;

	[StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
	[StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor, Work; public uint Flags; }
	[StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }

	const int GWL_EXSTYLE = -20;
	const int GWLP_HWNDPARENT = -8;
	const long WS_EX_TOOLWINDOW = 0x00000080L;
	const long WS_EX_APPWINDOW = 0x00040000L;
	const long WS_EX_NOACTIVATE = 0x08000000L;
	static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
	const uint SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002, SWP_NOACTIVATE = 0x0010, SWP_FRAMECHANGED = 0x0020, SWP_NOZORDER = 0x0004;
	const uint KEYUP = 0x0002;

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	delegate int ImageListGetIcon(IntPtr self, int index, uint flags, out IntPtr icon);

	static readonly string[] IgnoreClasses = { "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Progman", "WorkerW", "#32768" };
	static volatile bool monitorStarted = false;

	public static object IsLeftButtonDown()
	{
		return new Dictionary<string, object> { { "down", (GetAsyncKeyState(0x01) & 0x8000) != 0 } };
	}

	public static void StartMonitor()
	{
		if (monitorStarted) return;
		monitorStarted = true;
		var t = new Thread(MonitorLoop) { IsBackground = true, Name = "native-mon" };
		t.Start();
	}

	static void MonitorLoop()
	{
		string lastMax = null;
		bool lbDown = false, lbDrag = false;
		int lbStartX = 0, lbStartY = 0, lbX = int.MinValue, lbY = int.MinValue;
		int tick = 0;
		while (true)
		{
			try
			{
				// 每 45ms 检测外部左键拖拽
				bool down = (GetAsyncKeyState(0x01) & 0x8000) != 0;
				POINT pt; GetCursorPos(out pt);
				if (!down)
				{
					if (lbDrag)
					{
						lbDrag = false;
						Program.Send(new Dictionary<string, object> { { "ev", "lbtn" }, { "down", false }, { "x", pt.X }, { "y", pt.Y } });
					}
					lbDown = false;
				}
				else if (!lbDown)
				{
					lbDown = true; lbDrag = false; lbStartX = pt.X; lbStartY = pt.Y; lbX = pt.X; lbY = pt.Y;
				}
				else if (!lbDrag)
				{
					if (Math.Abs(pt.X - lbStartX) >= 14 || Math.Abs(pt.Y - lbStartY) >= 14)
					{
						uint fgPid; GetWindowThreadProcessId(GetForegroundWindow(), out fgPid);
						if (fgPid != Apps.ParentPid)
						{
							lbDrag = true;
							lbX = pt.X; lbY = pt.Y;
							Program.Send(new Dictionary<string, object> { { "ev", "lbtn" }, { "down", true }, { "x", pt.X }, { "y", pt.Y } });
						}
					}
				}
				else if (Math.Abs(pt.X - lbX) >= 6 || Math.Abs(pt.Y - lbY) >= 6)
				{
					lbX = pt.X; lbY = pt.Y;
					Program.Send(new Dictionary<string, object> { { "ev", "lbtn" }, { "down", true }, { "x", pt.X }, { "y", pt.Y } });
				}

				// 每 ~360ms 检测前台最大化状态
				if (tick % 8 == 0)
				{
					IntPtr hwnd = GetForegroundWindow();
					uint pid; GetWindowThreadProcessId(hwnd, out pid);
					string cls = WindowClass(hwnd);
					bool ignored = hwnd == IntPtr.Zero || pid == Apps.ParentPid || !IsWindowVisible(hwnd) || Array.IndexOf(IgnoreClasses, cls) >= 0;
					bool maximized = !ignored && IsZoomed(hwnd);
					string next = maximized ? "1" : "0";
					if (next != lastMax)
					{
						lastMax = next;
						Program.Send(new Dictionary<string, object> { { "ev", "maximized" }, { "active", maximized } });
					}
				}
				tick++;
			}
			catch { }
			Thread.Sleep(45);
		}
	}

	static string WindowClass(IntPtr hwnd)
	{
		if (hwnd == IntPtr.Zero) return "";
		var name = new StringBuilder(128);
		GetClassName(hwnd, name, name.Capacity);
		return name.ToString();
	}

	public static object DockStyle(long hv, bool noActivate)
	{
		if (hv == 0) return new Dictionary<string, object> { { "ok", false } };
		IntPtr hwnd = new IntPtr(hv);
		long ex = GetWindowLongPtr64(hwnd, GWL_EXSTYLE).ToInt64();
		long next = (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW;
		if (noActivate) next |= WS_EX_NOACTIVATE;
		else next &= ~WS_EX_NOACTIVATE;
		SetWindowLongPtr64(hwnd, GWL_EXSTYLE, new IntPtr(next));
		SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
		return new Dictionary<string, object> { { "ok", true } };
	}

	static IntPtr FindDesktopShellHost()
	{
		IntPtr progman = FindWindow("Progman", null);
		if (progman != IntPtr.Zero && FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
			return progman;
		IntPtr found = IntPtr.Zero;
		EnumWindows((h, l) => {
			if (FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) { found = h; return false; }
			return true;
		}, IntPtr.Zero);
		return found != IntPtr.Zero ? found : progman;
	}

	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
	[DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
	delegate bool EnumWinCb(IntPtr h, IntPtr l);
	[DllImport("user32.dll")] static extern bool EnumWindows(EnumWinCb cb, IntPtr l);

	static void PlaceAboveDesktopWallpaper(IntPtr hwnd, bool setFrame)
	{
		uint flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | (setFrame ? SWP_FRAMECHANGED : 0u);
		IntPtr host = FindDesktopShellHost();
		if (host != IntPtr.Zero)
		{
			// 放在桌面图标宿主层（含 Wallpaper Engine 动态壁纸）正上方，且必须跳过自身玻璃窗，
			// 防止 desktopWin 反被插入到液态玻璃下方导致文字被糊住！
			IntPtr prev = GetWindow(host, 3); // GW_HWNDPREV
			int guard = 0;
			while (prev != IntPtr.Zero && guard++ < 64 && (prev == hwnd || Glass.IsOwnGlassWindow(prev)))
			{
				prev = GetWindow(prev, 3);
			}
			if (prev != IntPtr.Zero && prev != hwnd)
			{
				SetWindowPos(hwnd, prev, 0, 0, 0, 0, flags);
				Glass.RestackNoTopmostBelow(hwnd);
				return;
			}
		}
		SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, flags);
		Glass.RestackNoTopmostBelow(hwnd);
	}

	public static object DesktopPin(long hv)
	{
		if (hv == 0) return new Dictionary<string, object> { { "ok", false } };
		IntPtr hwnd = new IntPtr(hv);
		long ex = GetWindowLongPtr64(hwnd, GWL_EXSTYLE).ToInt64();
		SetWindowLongPtr64(hwnd, GWL_EXSTYLE, new IntPtr((ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW));
		PlaceAboveDesktopWallpaper(hwnd, true);
		return new Dictionary<string, object> { { "ok", true } };
	}

	public static object DesktopSink(long hv)
	{
		if (hv == 0) return new Dictionary<string, object> { { "ok", false } };
		PlaceAboveDesktopWallpaper(new IntPtr(hv), false);
		return new Dictionary<string, object> { { "ok", true } };
	}

	[DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);

	// 毫秒级枚举本机全部已安装系统字体（剔除 @ 竖排字体）
	public static object ListSystemFonts()
	{
		var names = new List<string>();
		try
		{
			using (var col = new System.Drawing.Text.InstalledFontCollection())
			{
				foreach (var f in col.Families)
				{
					string n = (f.Name ?? "").Trim();
					if (n.Length > 0 && !n.StartsWith("@")) names.Add(n);
				}
			}
			names.Sort(StringComparer.CurrentCultureIgnoreCase);
		}
		catch { }
		return new Dictionary<string, object> { { "ok", true }, { "fonts", names } };
	}

	// 用单次 CopyFromScreen 内存截屏替代多次 GetPixel(GetDC(0))，彻底杜绝 DWM GPU 整屏同步卡死
	public static object SampleLuma(string spec)
	{
		var vals = new List<int>();
		try
		{
			int sw = Math.Max(640, GetSystemMetrics(0)), sh = Math.Max(480, GetSystemMetrics(1));
			using (var bmp = new System.Drawing.Bitmap(sw, sh, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
			{
				using (var gr = System.Drawing.Graphics.FromImage(bmp))
					gr.CopyFromScreen(0, 0, 0, 0, new System.Drawing.Size(sw, sh), System.Drawing.CopyPixelOperation.SourceCopy);
				foreach (string part in (spec ?? "").Split('|'))
				{
					string[] p = part.Split(',');
					int x, y, w, h;
					if (p.Length < 4 || !Int32.TryParse(p[0], out x) || !Int32.TryParse(p[1], out y) || !Int32.TryParse(p[2], out w) || !Int32.TryParse(p[3], out h))
					{ vals.Add(-1); continue; }
					int[,] pts = {
						{ Math.Max(2, Math.Min(sw - 3, x + w / 2)), Math.Max(2, y - 10) },
						{ Math.Max(2, Math.Min(sw - 3, x + w / 2)), Math.Min(sh - 3, y + h + 10) },
						{ Math.Max(2, x - 10), Math.Max(2, Math.Min(sh - 3, y + h / 2)) },
						{ Math.Min(sw - 3, x + w + 10), Math.Max(2, Math.Min(sh - 3, y + h / 2)) },
						{ Math.Max(2, x - 8), Math.Max(2, y - 8) }
					};
					double sum = 0;
					for (int i = 0; i < 5; i++)
					{
						var c = bmp.GetPixel(pts[i, 0], pts[i, 1]);
						sum += 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
					}
					vals.Add((int)Math.Round(sum / 5.0));
				}
			}
		}
		catch { return new Dictionary<string, object> { { "ok", false }, { "values", new int[0] } }; }
		return new Dictionary<string, object> { { "ok", true }, { "values", vals } };
	}

	static string GetSystemWallpaperFile()
	{
		try
		{
			using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Control Panel\Desktop"))
			{
				string p = Convert.ToString((k != null ? k.GetValue("WallPaper") : null) ?? "").Trim();
				if (p.Length > 0 && File.Exists(p)) return p;
			}
		}
		catch { }
		return "";
	}

	static bool IsWallpaperEngineRunning()
	{
		try
		{
			return Process.GetProcessesByName("wallpaper32").Length > 0 ||
				Process.GetProcessesByName("wallpaper64").Length > 0;
		}
		catch { return false; }
	}

	static bool IsDesktopWallpaperPoint(int x, int y, long desktopHwnd)
	{
		try
		{
			IntPtr h = WindowFromPoint(new POINT { X = x, Y = y });
			if (h == IntPtr.Zero) return false;
			IntPtr root = GetAncestor(h, GA_ROOT);
			if (root == IntPtr.Zero) root = h;
			// desktopWin 位于 HWND_BOTTOM 紧贴桌面壁纸正上方，若命中 desktopWin 说明上方无任何应用窗口遮挡
			if (desktopHwnd != 0 && root.ToInt64() == desktopHwnd) return true;
			var sb = new StringBuilder(64);
			GetClassName(root, sb, sb.Capacity);
			string cls = sb.ToString();
			return cls == "Progman" || cls == "WorkerW" || cls == "SHELLDLL_DefView";
		}
		catch { return false; }
	}

	static long GetWallpaperEngineConfigTicks()
	{
		try
		{
			using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\WallpaperEngine"))
			{
				string exe = Convert.ToString((k != null ? k.GetValue("installPath") : null) ?? "").Trim();
				if (exe.Length > 0)
				{
					string dir = Path.GetDirectoryName(exe);
					if (!string.IsNullOrEmpty(dir))
					{
						string cfg = Path.Combine(dir, "config.json");
						if (File.Exists(cfg)) return File.GetLastWriteTimeUtc(cfg).Ticks;
					}
				}
			}
		}
		catch { }
		return 0;
	}

	static bool IsValidNonBlackFrame(System.Drawing.Bitmap bmp)
	{
		try
		{
			int w = bmp.Width, h = bmp.Height;
			double sum = 0, sumSq = 0; int cnt = 0;
			for (int gy = 0; gy < 4; gy++)
			{
				int py = Math.Max(1, Math.Min(h - 2, (int)(h * (0.15 + gy * 0.22))));
				for (int gx = 0; gx < 6; gx++)
				{
					int px = Math.Max(1, Math.Min(w - 2, (int)(w * (0.10 + gx * 0.16))));
					var c = bmp.GetPixel(px, py);
					double l = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
					sum += l; sumSq += l * l; cnt++;
				}
			}
			if (cnt == 0) return false;
			double mean = sum / cnt;
			double std = Math.Sqrt(Math.Max(0, sumSq / cnt - mean * mean));
			return mean > 2.5 && (std > 3.5 || mean > 12.0);
		}
		catch { return false; }
	}

	// 尝试用 PrintWindow(PW_RENDERFULLCONTENT) 直接抓取底层 Wallpaper Engine 渲染窗口
	// 同时兼容 Win10/Win11 23H2 顶层 WorkerW 和 Win11 24H2/26H2 内嵌于 Progman 的子 WorkerW（严格排除带桌面图标的层）
	static System.Drawing.Bitmap TryCaptureWorkerWBitmap(int sw, int sh, int targetW, int targetH, bool updateHiRes)
	{
		var candidates = new List<IntPtr>();
		try
		{
			IntPtr progman = FindWindow("Progman", null);
			if (progman != IntPtr.Zero)
			{
				EnumChildWindows(progman, delegate(IntPtr ch, IntPtr l)
				{
					if (!IsWindowVisible(ch)) return true;
					var sb = new StringBuilder(64);
					GetClassName(ch, sb, sb.Capacity);
					string cls = sb.ToString();
					if (cls == "SHELLDLL_DefView" || cls == "SysListView32" || cls == "SysHeader32") return true;
					// 跳过包含桌面图标列表 SHELLDLL_DefView 的窗口
					if (FindWindowEx(ch, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) return true;
					RECT rc;
					if (GetWindowRect(ch, out rc) && (rc.Right - rc.Left) >= sw * 0.7 && (rc.Bottom - rc.Top) >= sh * 0.7)
					{
						if (cls == "WorkerW")
						{
							// 优先把 WorkerW 内部的可见 Wallpaper Engine 纯渲染子窗口排在前面（无桌面图标！）
							IntPtr sub = FindWindowEx(ch, IntPtr.Zero, null, null);
							if (sub != IntPtr.Zero && IsWindowVisible(sub)) candidates.Insert(0, sub);
							candidates.Add(ch);
						}
						else
						{
							// 如 Wallpaper Engine 直接挂载的渲染子窗口（WP_Window / Chrome_WidgetWin_1 等）
							candidates.Insert(0, ch);
						}
					}
					return true;
				}, IntPtr.Zero);
			}
			EnumWindows(delegate(IntPtr h, IntPtr l)
			{
				if (!IsWindowVisible(h)) return true;
				var sb = new StringBuilder(64);
				GetClassName(h, sb, sb.Capacity);
				string cls = sb.ToString();
				if (cls == "WorkerW")
				{
					IntPtr defView = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
					IntPtr child = FindWindowEx(h, IntPtr.Zero, null, null);
					RECT rc;
					if (defView == IntPtr.Zero && child != IntPtr.Zero && GetWindowRect(h, out rc))
					{
						int rw = rc.Right - rc.Left, rh = rc.Bottom - rc.Top;
						if (rw >= sw * 0.7 && rh >= sh * 0.7)
						{
							candidates.Insert(0, child);
							candidates.Add(h);
						}
					}
				}
				return true;
			}, IntPtr.Zero);
		}
		catch { }

		var seen = new HashSet<long>();
		foreach (var h in candidates)
		{
			if (!seen.Add(h.ToInt64())) continue;
			try
			{
				RECT rc;
				if (!GetWindowRect(h, out rc)) continue;
				int rw = Math.Max(64, Math.Min(3840, rc.Right - rc.Left));
				int rh = Math.Max(64, Math.Min(2160, rc.Bottom - rc.Top));
				lock (WorkerWCapLock)
				{
					// 复用单一全屏抓图缓冲区，但每次抓图前必须清空为纯黑并检查 PrintWindow 返回值，
					// 彻底杜绝切换壁纸后旧像素残留在缓冲区内导致误判为有效帧！
					if (workerWCapBmp == null || workerWCapBmp.Width != rw || workerWCapBmp.Height != rh)
					{
						if (workerWCapBmp != null) { try { workerWCapBmp.Dispose(); } catch { } }
						workerWCapBmp = new System.Drawing.Bitmap(rw, rh, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
					}
					bool pwOk = false;
					using (var gr = System.Drawing.Graphics.FromImage(workerWCapBmp))
					{
						gr.Clear(System.Drawing.Color.Black);
						IntPtr hdc = gr.GetHdc();
						try { pwOk = PrintWindow(h, hdc, PW_RENDERFULLCONTENT); }
						finally { gr.ReleaseHdc(hdc); }
					}
					if (!pwOk) continue;
					if (IsValidNonBlackFrame(workerWCapBmp))
					{
						// 精准裁出主显示器区域 (0,0,sw,sh)，避免多屏或偏移 WorkerW 导致景深坐标整体错位！
						System.Drawing.RectangleF srcRect = new System.Drawing.RectangleF(0, 0, workerWCapBmp.Width, workerWCapBmp.Height);
						if (rc.Left <= 0 && rc.Top <= 0 && rc.Right >= sw && rc.Bottom >= sh)
						{
							int cx = Math.Max(0, Math.Min(workerWCapBmp.Width - 1, -rc.Left));
							int cy = Math.Max(0, Math.Min(workerWCapBmp.Height - 1, -rc.Top));
							int cw = Math.Max(1, Math.Min(workerWCapBmp.Width - cx, sw));
							int ch = Math.Max(1, Math.Min(workerWCapBmp.Height - cy, sh));
							srcRect = new System.Drawing.RectangleF(cx, cy, cw, ch);
						}
						if (updateHiRes) UpdateHiResWallpaper(workerWCapBmp, srcRect);
						var scaled = new System.Drawing.Bitmap(targetW, targetH, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
						using (var gr = System.Drawing.Graphics.FromImage(scaled))
						{
							gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
							gr.DrawImage(workerWCapBmp, new System.Drawing.RectangleF(0, 0, targetW, targetH), srcRect, System.Drawing.GraphicsUnit.Pixel);
						}
						return scaled;
					}
				}
			}
			catch { }
		}
		return null;
	}

	static long rejectedWorkerWTicks = -1;

	// 通用真画面一致性交叉校验：防止 Wallpaper Engine 播放 3D/视频壁纸时 PrintWindow 抓到底层过期的 Windows 静态壁纸！
	static bool VerifyBitmapMatchesVisibleDesktop(System.Drawing.Bitmap bmp, int sw, int sh, long desktopHwnd, out int checkedOut)
	{
		checkedOut = 0;
		if (bmp == null) return false;
		try
		{
			int checkedCnt = 0;
			double diffSum = 0;
			int bw = bmp.Width, bh = bmp.Height;
			using (var probe = new System.Drawing.Bitmap(1, 1, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
			using (var gr = System.Drawing.Graphics.FromImage(probe))
			{
				for (int gy = 0; gy < 4 && checkedCnt < 8; gy++)
				{
					int sy = Math.Max(2, Math.Min(sh - 3, (int)(sh * (0.14 + gy * 0.22))));
					for (int gx = 0; gx < 4 && checkedCnt < 8; gx++)
					{
						int sx = Math.Max(2, Math.Min(sw - 3, (int)(sw * (0.12 + gx * 0.25))));
						if (!IsDesktopWallpaperPoint(sx, sy, desktopHwnd)) continue;
						gr.CopyFromScreen(sx, sy, 0, 0, new System.Drawing.Size(1, 1), System.Drawing.CopyPixelOperation.SourceCopy);
						var sc = probe.GetPixel(0, 0);
						int bx = Math.Max(0, Math.Min(bw - 1, (int)Math.Round((double)sx / sw * (bw - 1))));
						int by = Math.Max(0, Math.Min(bh - 1, (int)Math.Round((double)sy / sh * (bh - 1))));
						var bc = bmp.GetPixel(bx, by);
						diffSum += (Math.Abs(sc.R - bc.R) + Math.Abs(sc.G - bc.G) + Math.Abs(sc.B - bc.B)) / 3.0;
						checkedCnt++;
					}
				}
			}
			checkedOut = checkedCnt;
			// 只要露出 >=3 个裸露桌面点，且与 WorkerW 抓图平均色差 > 26，即判定 WorkerW 是底层旧静态底图！
			if (checkedCnt >= 3 && (diffSum / checkedCnt) > 26.0) return false;
		}
		catch { }
		return true;
	}

	// 使用 4x4 区域均值来提取 5 色壁纸调色板（彻底消除动态海浪/星光单像素抖动导致的色彩来回跳！）
	static void AnalyzePaletteFromBitmap(System.Drawing.Bitmap bmp, bool filterDesktopPoints, int sw, int sh, long desktopHwnd, out int avgLuma, out List<int[]> picked, out int validCnt, out long coarseSig)
	{
		picked = new List<int[]>();
		avgLuma = 128;
		validCnt = 0;
		coarseSig = 17;
		int bw = bmp.Width, bh = bmp.Height;
		var candidates = new List<Tuple<double, int[]>>();
		double lumaSum = 0;
		for (int gy = 0; gy < 4; gy++)
		{
			int y0 = (gy * bh) / 4, y1 = Math.Max(y0 + 1, ((gy + 1) * bh) / 4);
			int stepY = Math.Max(1, (y1 - y0) / 5);
			for (int gx = 0; gx < 4; gx++)
			{
				if (filterDesktopPoints)
				{
					int sx = Math.Max(1, Math.Min(sw - 2, (int)(sw * (0.125 + gx * 0.25))));
					int sy = Math.Max(1, Math.Min(sh - 2, (int)(sh * (0.125 + gy * 0.25))));
					if (!IsDesktopWallpaperPoint(sx, sy, desktopHwnd)) continue;
				}
				int x0 = (gx * bw) / 4, x1 = Math.Max(x0 + 1, ((gx + 1) * bw) / 4);
				int stepX = Math.Max(1, (x1 - x0) / 5);
				long sr = 0, sg = 0, sb = 0; int cnt = 0;
				for (int py = y0; py < y1; py += stepY)
				{
					for (int px = x0; px < x1; px += stepX)
					{
						var pc = bmp.GetPixel(px, py);
						sr += pc.R; sg += pc.G; sb += pc.B; cnt++;
					}
				}
				if (cnt < 1) continue;
				int r = (int)(sr / cnt), g = (int)(sg / cnt), b = (int)(sb / cnt);
				coarseSig = coarseSig * 31 + (((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5));
				int max = Math.Max(r, Math.Max(g, b)), min = Math.Min(r, Math.Min(g, b));
				double luma = 0.299 * r + 0.587 * g + 0.114 * b;
				lumaSum += luma; validCnt++;
				double sat = max > 0 ? (double)(max - min) / max : 0;
				double score = sat * 1.8 + (1.0 - Math.Abs(luma - 135.0) / 150.0) * 0.8;
				if (luma < 24 || luma > 246) score *= 0.25;
				candidates.Add(Tuple.Create(score, new[] { r, g, b }));
			}
		}
		if (validCnt > 0) avgLuma = (int)Math.Round(lumaSum / validCnt);
		candidates.Sort((a, b) => b.Item1.CompareTo(a.Item1));
		foreach (var cand in candidates)
		{
			var rgb = cand.Item2;
			bool tooClose = false;
			foreach (var ex in picked)
			{
				if (Math.Abs(rgb[0] - ex[0]) + Math.Abs(rgb[1] - ex[1]) + Math.Abs(rgb[2] - ex[2]) < 62) { tooClose = true; break; }
			}
			if (!tooClose) { picked.Add(rgb); if (picked.Count >= 5) break; }
		}
		if (picked.Count == 0) picked.Add(new[] { 96, 165, 250 });
	}

	static byte[] ExtractRgb24(System.Drawing.Bitmap bmp)
	{
		int w = bmp.Width, h = bmp.Height;
		var rect = new System.Drawing.Rectangle(0, 0, w, h);
		var bd = bmp.LockBits(rect, System.Drawing.Imaging.ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
		try
		{
			int stride = bd.Stride;
			byte[] rowBuf = new byte[stride];
			byte[] raw = new byte[w * h * 3];
			for (int y = 0; y < h; y++)
			{
				Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + y * stride), rowBuf, 0, stride);
				int dstRow = y * w * 3;
				for (int x = 0; x < w; x++)
				{
					int d = dstRow + x * 3;
					int s = x * 3;
					raw[d] = rowBuf[s + 2];     // R
					raw[d + 1] = rowBuf[s + 1]; // G
					raw[d + 2] = rowBuf[s];     // B
				}
			}
			return raw;
		}
		finally { bmp.UnlockBits(bd); }
	}

	[DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
	[DllImport("kernel32.dll")] static extern bool SetProcessWorkingSetSize(IntPtr proc, IntPtr minSize, IntPtr maxSize);

	static readonly object WorkerWCapLock = new object();
	static System.Drawing.Bitmap workerWCapBmp = null;
	static int lastTrimTick = 0;

	public static void MaybeTrimMemory(bool force)
	{
		try
		{
			int now = Environment.TickCount;
			if (!force && lastTrimTick != 0 && unchecked((uint)(now - lastTrimTick)) < 45000u) return;
			lastTrimTick = now;
			GC.Collect(2, GCCollectionMode.Optimized, false);
			SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
		}
		catch { }
	}

	static string lastFrameStaticSig = "";
	static Dictionary<string, object> lastFrameStaticResult = null;
	static readonly object HiResLock = new object();
	static System.Drawing.Bitmap lastHiResWallpaper = null;

	// 缓存一份高清晰度（最高 1280x720，仍为 448x252 深度图的 ~3 倍精度，内存减半）纯净壁纸位图，供局部时钟框做 1px 级彩色引导滤波！
	static void UpdateHiResWallpaper(System.Drawing.Bitmap src, System.Drawing.RectangleF srcRect)
	{
		if (src == null || srcRect.Width < 16 || srcRect.Height < 16) return;
		try
		{
			double scale = Math.Min(1.0, Math.Min(1280.0 / srcRect.Width, 720.0 / srcRect.Height));
			int hw = Math.Max(64, (int)Math.Round(srcRect.Width * scale));
			int hh = Math.Max(36, (int)Math.Round(srcRect.Height * scale));
			var hi = new System.Drawing.Bitmap(hw, hh, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
			using (var gr = System.Drawing.Graphics.FromImage(hi))
			{
				gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
				gr.DrawImage(src, new System.Drawing.RectangleF(0, 0, hw, hh), srcRect, System.Drawing.GraphicsUnit.Pixel);
			}
			lock (HiResLock)
			{
				if (lastHiResWallpaper != null) { try { lastHiResWallpaper.Dispose(); } catch { } }
				lastHiResWallpaper = hi;
			}
		}
		catch { }
	}

	// 从内存高清壁纸缓存中按归一化矩形秒级裁出时钟局部锐利原图 RGB24（~2ms，零截屏闪烁）
	public static object CropWallpaperRegion(double rx, double ry, double rw, double rh, int outW, int outH)
	{
		int cw = Math.Max(64, Math.Min(480, outW > 0 ? outW : 320));
		int ch = Math.Max(36, Math.Min(280, outH > 0 ? outH : 180));
		double crx = Math.Max(0.0, Math.Min(0.98, rx));
		double cry = Math.Max(0.0, Math.Min(0.98, ry));
		double crw = Math.Max(0.01, Math.Min(rw, 1.0 - crx));
		double crh = Math.Max(0.01, Math.Min(rh, 1.0 - cry));
		try
		{
			System.Drawing.Bitmap crop = null;
			lock (HiResLock)
			{
				if (lastHiResWallpaper == null) return new Dictionary<string, object> { { "ok", false } };
				int bw = lastHiResWallpaper.Width, bh = lastHiResWallpaper.Height;
				var srcRect = new System.Drawing.RectangleF((float)(crx * bw), (float)(cry * bh), (float)(crw * bw), (float)(crh * bh));
				crop = new System.Drawing.Bitmap(cw, ch, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
				using (var gr = System.Drawing.Graphics.FromImage(crop))
				{
					gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
					gr.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
					gr.DrawImage(lastHiResWallpaper, new System.Drawing.RectangleF(0, 0, cw, ch), srcRect, System.Drawing.GraphicsUnit.Pixel);
				}
			}
			using (crop)
			{
				return new Dictionary<string, object> {
					{ "ok", true },
					{ "w", cw },
					{ "h", ch },
					{ "rgb", Convert.ToBase64String(ExtractRgb24(crop)) }
				};
			}
		}
		catch (Exception ex)
		{
			return new Dictionary<string, object> { { "ok", false }, { "err", ex.Message } };
		}
	}

	// 采集整屏纯净壁纸帧（448x252 RGB24 + 5色壁纸调色板 + 稳定切换指纹 + 高清局部引导原图缓存）
	// 严格杜绝把前台应用窗口（Antigravity / Wallpaper Engine UI / QQ）截进 AI 深度图！
	public static object CaptureWallpaperFrame(int targetW, int targetH, bool needRgb, double focusRx, double focusRy, double focusRw, double focusRh, long desktopHwnd)
	{
		int tw = Math.Max(64, Math.Min(560, targetW > 0 ? targetW : 448));
		int th = Math.Max(36, Math.Min(360, targetH > 0 ? targetH : 252));
		try
		{
			int sw = Math.Max(640, GetSystemMetrics(0)), sh = Math.Max(480, GetSystemMetrics(1));
			bool weRunning = IsWallpaperEngineRunning();
			string wpFile = !weRunning ? GetSystemWallpaperFile() : "";
			string wpSig = "";
			string source = "";
			int bareCnt = 24;

			if (!string.IsNullOrEmpty(wpFile))
			{
				try
				{
					var fi = new FileInfo(wpFile);
					wpSig = "file:" + wpFile + "|" + fi.Length + "|" + fi.LastWriteTimeUtc.Ticks;
					if (!needRgb && wpSig == lastFrameStaticSig && lastFrameStaticResult != null)
					{
						var slim = new Dictionary<string, object>(lastFrameStaticResult);
						slim.Remove("rgb");
						return slim;
					}
					if (needRgb && wpSig == lastFrameStaticSig && lastFrameStaticResult != null && lastFrameStaticResult.ContainsKey("rgb"))
					{
						return lastFrameStaticResult;
					}
				}
				catch { }
			}

			System.Drawing.Bitmap bmp = null;
			bool fromScreen = false;

			// 路径 1：系统静态壁纸原图按 Windows Fill 模式精准裁剪缩放（0闪烁、100%不受任何前景窗口干扰）
			if (!string.IsNullOrEmpty(wpFile))
			{
				try
				{
					using (var orig = new System.Drawing.Bitmap(wpFile))
					{
						double imgW = orig.Width, imgH = orig.Height;
						double scrAspect = (double)sw / sh, imgAspect = imgW / imgH;
						double visW, visH, visX, visY;
						if (imgAspect > scrAspect) { visH = imgH; visW = imgH * scrAspect; visX = (imgW - visW) * 0.5; visY = 0; }
						else { visW = imgW; visH = imgW / scrAspect; visX = 0; visY = (imgH - visH) * 0.5; }
						var fillRect = new System.Drawing.RectangleF((float)visX, (float)visY, (float)visW, (float)visH);
						if (needRgb) UpdateHiResWallpaper(orig, fillRect);
						bmp = new System.Drawing.Bitmap(tw, th, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
						using (var gr = System.Drawing.Graphics.FromImage(bmp))
						{
							gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
							gr.DrawImage(orig, new System.Drawing.RectangleF(0, 0, tw, th),
								fillRect,
								System.Drawing.GraphicsUnit.Pixel);
						}
						source = "static";
					}
				}
				catch { if (bmp != null) { bmp.Dispose(); bmp = null; } }
			}

			// 路径 2：Wallpaper Engine 动态壁纸优先直抓底层 WorkerW 渲染窗口，并与真实裸露桌面做 1ms 色彩交叉校验
			// 一旦某张壁纸（weTicks）被识破 WorkerW 返回的是旧底图，记住它直到下次换壁纸，绝不因后来打开窗口而反悔回退！
			if (bmp == null && weRunning)
			{
				long curWeTicks = GetWallpaperEngineConfigTicks();
				if (curWeTicks > 0 && curWeTicks == rejectedWorkerWTicks)
				{
					// 当前 WE 壁纸已知是 3D/视频硬件渲染（WorkerW 为旧静态图），直接走路径 3 真屏安全抓帧
				}
				else
				{
					bmp = TryCaptureWorkerWBitmap(sw, sh, tw, th, needRgb);
					if (bmp != null)
					{
						int checkedPts;
						if (VerifyBitmapMatchesVisibleDesktop(bmp, sw, sh, desktopHwnd, out checkedPts))
						{
							if (checkedPts >= 3) rejectedWorkerWTicks = -1;
							source = "workerw";
						}
						else
						{
							if (curWeTicks > 0) rejectedWorkerWTicks = curWeTicks;
							try { bmp.Dispose(); } catch { }
							bmp = null;
						}
					}
				}
			}

			// 路径 3：D3D11 独占壁纸严格安全截屏（需要桌面真正干净、无前景窗口遮挡时钟区域才允许抓取 RGB 喂给 AI！）
			if (bmp == null)
			{
				fromScreen = true;
				bareCnt = 0;
				for (int gy = 0; gy < 4; gy++)
				{
					int sy = Math.Max(1, Math.Min(sh - 2, (int)(sh * (0.12 + gy * 0.22))));
					for (int gx = 0; gx < 6; gx++)
					{
						int sx = Math.Max(1, Math.Min(sw - 2, (int)(sw * (0.08 + gx * 0.168))));
						if (IsDesktopWallpaperPoint(sx, sy, desktopHwnd)) bareCnt++;
					}
				}
				// 加密检查指定时钟文字区域（含左右边缘 0.02~0.98）是否 100% 裸露，防止应用窗口压住时钟一角被截进壁纸底图
				bool focusClear = true;
				if (focusRw > 0.01 && focusRh > 0.01)
				{
					double[] fxArr = new double[] { 0.02, 0.25, 0.50, 0.75, 0.98 };
					double[] fyArr = new double[] { 0.05, 0.50, 0.95 };
					for (int fy = 0; fy < fyArr.Length && focusClear; fy++)
					{
						int sy = Math.Max(1, Math.Min(sh - 2, (int)Math.Round(sh * (focusRy + focusRh * fyArr[fy]))));
						for (int fx = 0; fx < fxArr.Length && focusClear; fx++)
						{
							int sx = Math.Max(1, Math.Min(sw - 2, (int)Math.Round(sw * (focusRx + focusRw * fxArr[fx]))));
							if (!IsDesktopWallpaperPoint(sx, sy, desktopHwnd)) focusClear = false;
						}
					}
				}
				// 获取 AI 深度帧时，在 screen 截屏回退模式下必须桌面几乎完全干净（>=22/24 裸露，仅容许底部 Dock 占 1~2 点）
				// 严禁在桌面上开着半屏/侧边应用窗口时截屏覆盖深度缓存，彻底杜绝把前景窗口当成壁纸物体削掉时钟！
				if (string.IsNullOrEmpty(wpSig) && weRunning)
				{
					long weTicks = GetWallpaperEngineConfigTicks();
					if (weTicks > 0) wpSig = "we:" + weTicks;
				}
				if (needRgb && (!focusClear || bareCnt < 22))
				{
					return new Dictionary<string, object> { { "ok", false }, { "covered", true }, { "bare", bareCnt }, { "focusClear", focusClear }, { "sig", wpSig } };
				}
				if (!needRgb && bareCnt < 12)
				{
					return new Dictionary<string, object> { { "ok", false }, { "covered", true }, { "bare", bareCnt }, { "sig", wpSig } };
				}
				using (var full = new System.Drawing.Bitmap(sw, sh, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
				{
					using (var gr = System.Drawing.Graphics.FromImage(full))
						gr.CopyFromScreen(0, 0, 0, 0, new System.Drawing.Size(sw, sh), System.Drawing.CopyPixelOperation.SourceCopy);
					if (needRgb) UpdateHiResWallpaper(full, new System.Drawing.RectangleF(0, 0, full.Width, full.Height));
					bmp = new System.Drawing.Bitmap(tw, th, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
					using (var gr = System.Drawing.Graphics.FromImage(bmp))
					{
						gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
						gr.DrawImage(full, 0, 0, tw, th);
					}
				}
				source = "screen";
			}

			using (bmp)
			{
				int avgLuma, validCnt;
				long coarseSig;
				List<int[]> picked;
				AnalyzePaletteFromBitmap(bmp, fromScreen, sw, sh, desktopHwnd, out avgLuma, out picked, out validCnt, out coarseSig);
				if (fromScreen && validCnt < 8)
				{
					return new Dictionary<string, object> { { "ok", false }, { "covered", true } };
				}
				if (string.IsNullOrEmpty(wpSig))
				{
					long weTicks = weRunning ? GetWallpaperEngineConfigTicks() : 0;
					wpSig = weRunning ? ("we:" + weTicks) : ("scr:" + (avgLuma >> 4));
				}

				// 计算 4x4=16 宫格区域平均 RGB 向量（48 个整数）：既能 100% 瞬间发现任何壁纸切换（不依赖 WE config.json 延迟写盘），
				// 又完全抗动态壁纸飘雪/云动/星光粒子微弱抖动！
				int[] grid16 = new int[48];
				int bw2 = bmp.Width, bh2 = bmp.Height;
				int gi = 0;
				for (int gy = 0; gy < 4; gy++)
				{
					int y0 = (gy * bh2) / 4, y1 = Math.Max(y0 + 1, ((gy + 1) * bh2) / 4);
					int stepY = Math.Max(1, (y1 - y0) / 5);
					for (int gx = 0; gx < 4; gx++)
					{
						int x0 = (gx * bw2) / 4, x1 = Math.Max(x0 + 1, ((gx + 1) * bw2) / 4);
						int stepX = Math.Max(1, (x1 - x0) / 5);
						long sr = 0, sg = 0, sb = 0; int cnt = 0;
						for (int py = y0; py < y1; py += stepY)
						{
							for (int px = x0; px < x1; px += stepX)
							{
								var pc = bmp.GetPixel(px, py);
								sr += pc.R; sg += pc.G; sb += pc.B; cnt++;
							}
						}
						if (cnt < 1) cnt = 1;
						grid16[gi++] = (int)(sr / cnt);
						grid16[gi++] = (int)(sg / cnt);
						grid16[gi++] = (int)(sb / cnt);
					}
				}

				var res = new Dictionary<string, object> {
					{ "ok", true },
					{ "source", source },
					{ "sig", wpSig },
					{ "grid", grid16 },
					{ "bare", bareCnt },
					{ "w", tw },
					{ "h", th },
					{ "light", avgLuma > 142 },
					{ "luma", avgLuma },
					{ "primary", picked[0] },
					{ "secondary", picked.Count > 1 ? picked[1] : picked[0] },
					{ "palette", picked }
				};
				if (needRgb)
				{
					res["rgb"] = Convert.ToBase64String(ExtractRgb24(bmp));
				}
				if (wpSig.StartsWith("file:") && needRgb)
				{
					lastFrameStaticSig = wpSig;
					lastFrameStaticResult = res;
				}
				MaybeTrimMemory(false);
				return res;
			}
		}
		catch (Exception ex)
		{
			return new Dictionary<string, object> { { "ok", false }, { "err", ex.GetType().Name + ": " + ex.Message } };
		}
	}

	public static object SampleWallpaperColors()
	{
		return CaptureWallpaperFrame(240, 135, false, 0, 0, 0, 0, 0);
	}

	private static double cachedBgR = 165, cachedBgG = 198, cachedBgB = 228;
	private static int cachedBgTick = 0;

	private static void RefreshGlobalSkyRef()
	{
		int now = Environment.TickCount;
		if (cachedBgTick != 0 && unchecked(now - cachedBgTick) < 8000) return;
		cachedBgTick = now;
		try
		{
			int sw = Math.Max(640, GetSystemMetrics(0)), sh = Math.Max(480, GetSystemMetrics(1));
			int topH = Math.Max(100, (int)(sh * 0.42));
			using (var bmp = new System.Drawing.Bitmap(sw, topH, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
			{
				using (var gr = System.Drawing.Graphics.FromImage(bmp))
					gr.CopyFromScreen(0, 0, 0, 0, new System.Drawing.Size(sw, topH), System.Drawing.CopyPixelOperation.SourceCopy);
				var bins = new Dictionary<int, int>();
				var sumR = new Dictionary<int, long>();
				var sumG = new Dictionary<int, long>();
				var sumB = new Dictionary<int, long>();
				for (int y = 8; y < topH - 8; y += 14)
				{
					for (int x = 16; x < sw - 16; x += 24)
					{
						var c = bmp.GetPixel(x, y);
						int k = ((c.R >> 4) << 8) | ((c.G >> 4) << 4) | (c.B >> 4);
						bins[k] = (bins.ContainsKey(k) ? bins[k] : 0) + 1;
						sumR[k] = (sumR.ContainsKey(k) ? sumR[k] : 0) + c.R;
						sumG[k] = (sumG.ContainsKey(k) ? sumG[k] : 0) + c.G;
						sumB[k] = (sumB.ContainsKey(k) ? sumB[k] : 0) + c.B;
					}
				}
				int bestK = -1, bestCnt = 0;
				foreach (var kv in bins)
				{
					if (kv.Value > bestCnt) { bestCnt = kv.Value; bestK = kv.Key; }
				}
				if (bestK >= 0 && bestCnt > 0)
				{
					cachedBgR = (double)sumR[bestK] / bestCnt;
					cachedBgG = (double)sumG[bestK] / bestCnt;
					cachedBgB = (double)sumB[bestK] / bestCnt;
				}
			}
		}
		catch { }
	}

	// 手机锁屏级文字景深遮罩（CSS mask-image 反转遮罩）：
	// 1. 自适应天空方差阈值：无论暗夜星空雪山（色差小但天空极均匀）还是晴空樱花，都能精准分离前景山峰/树枝/建筑
	// 2. 输出只作用在时间文字上的 Alpha Mask：背景=不透明(显示文字)，前景物体=透明(镂空文字露出真实壁纸前景！)
	public static object SampleDepthMask(double rx, double ry, double rw, double rh)
	{
		if (rw <= 0.01 || rh <= 0.01 || rw > 1.05 || rh > 1.05) return new Dictionary<string, object> { { "ok", false }, { "err", "bad-ratio" } };
		try
		{
			double crx = Math.Max(0.0, Math.Min(0.98, rx));
			double cry = Math.Max(0.0, Math.Min(0.98, ry));
			double crw = Math.Min(rw, 1.0 - crx);
			double crh = Math.Min(rh, 1.0 - cry);
			if (crw <= 0.01 || crh <= 0.01) return new Dictionary<string, object> { { "ok", false }, { "err", "empty-ratio" } };

			int sw = Math.Max(640, GetSystemMetrics(0)), sh = Math.Max(480, GetSystemMetrics(1));
			int targetW = Math.Max(60, Math.Min(720, (int)Math.Round(sw * crw)));
			int targetH = Math.Max(30, Math.Min(480, (int)Math.Round(sh * crh)));
			int cw = targetW, ch = targetH;

			System.Drawing.Bitmap src = null;
			// 静态壁纸优先直接从系统壁纸原图按 Windows Fill 居中铺满映射裁剪（100% 免疫 DPI 缩放与前景窗口遮挡）
			bool useStaticFile = !IsWallpaperEngineRunning();
			string wpFile = useStaticFile ? GetSystemWallpaperFile() : "";
			if (!string.IsNullOrEmpty(wpFile))
			{
				try
				{
					using (var orig = new System.Drawing.Bitmap(wpFile))
					{
						double imgW = orig.Width, imgH = orig.Height;
						double scrAspect = (double)sw / sh;
						double imgAspect = imgW / imgH;
						double visW, visH, visX, visY;
						if (imgAspect > scrAspect)
						{
							visH = imgH;
							visW = imgH * scrAspect;
							visX = (imgW - visW) * 0.5;
							visY = 0;
						}
						else
						{
							visW = imgW;
							visH = imgW / scrAspect;
							visX = 0;
							visY = (imgH - visH) * 0.5;
						}
						var srcRect = new System.Drawing.RectangleF(
							(float)(visX + visW * crx),
							(float)(visY + visH * cry),
							(float)Math.Max(4.0, visW * crw),
							(float)Math.Max(4.0, visH * crh));
						src = new System.Drawing.Bitmap(cw, ch, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
						using (var gr = System.Drawing.Graphics.FromImage(src))
						{
							gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
							gr.DrawImage(orig, new System.Drawing.RectangleF(0, 0, cw, ch), srcRect, System.Drawing.GraphicsUnit.Pixel);
						}
					}
				}
				catch { if (src != null) { src.Dispose(); src = null; } }
			}

			// 动态壁纸（Wallpaper Engine）用同一坐标系 GetSystemMetrics * 归一化比例截屏，彻底消除 DPI 偏移
			if (src == null)
			{
				int sx = Math.Max(0, Math.Min(sw - 10, (int)Math.Round(sw * crx)));
				int sy = Math.Max(0, Math.Min(sh - 10, (int)Math.Round(sh * cry)));
				int capW = Math.Max(30, Math.Min(sw - sx, (int)Math.Round(sw * crw)));
				int capH = Math.Max(20, Math.Min(sh - sy, (int)Math.Round(sh * crh)));
				using (var rawCap = new System.Drawing.Bitmap(capW, capH, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
				{
					using (var gr = System.Drawing.Graphics.FromImage(rawCap))
						gr.CopyFromScreen(sx, sy, 0, 0, new System.Drawing.Size(capW, capH), System.Drawing.CopyPixelOperation.SourceCopy);
					src = new System.Drawing.Bitmap(cw, ch, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
					using (var gr = System.Drawing.Graphics.FromImage(src))
					{
						gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
						gr.DrawImage(rawCap, 0, 0, cw, ch);
					}
				}
			}

			using (src)
			{

				var rect = new System.Drawing.Rectangle(0, 0, cw, ch);
				var bd = src.LockBits(rect, System.Drawing.Imaging.ImageLockMode.ReadWrite, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
				try
				{
					int stride = bd.Stride;
					byte[] buf = new byte[stride * ch];
					Marshal.Copy(bd.Scan0, buf, 0, buf.Length);

					// 1. 从顶部 16% 提取背景主色及其归一化色度（对暗夜星空、晴空、晚霞、纯色背景均精准有效）
					int topRows = Math.Max(4, ch / 6);
					var bins = new Dictionary<int, int>();
					var sR = new Dictionary<int, long>();
					var sG = new Dictionary<int, long>();
					var sB = new Dictionary<int, long>();
					for (int py = 0; py < topRows; py++)
					{
						int row = py * stride;
						for (int px = 0; px < cw; px++)
						{
							int off = row + px * 4;
							int b = buf[off], g = buf[off + 1], r = buf[off + 2];
							int k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
							bins[k] = (bins.ContainsKey(k) ? bins[k] : 0) + 1;
							sR[k] = (sR.ContainsKey(k) ? sR[k] : 0) + r;
							sG[k] = (sG.ContainsKey(k) ? sG[k] : 0) + g;
							sB[k] = (sB.ContainsKey(k) ? sB[k] : 0) + b;
						}
					}
					int bestK = -1, bestCnt = 0;
					foreach (var kv in bins) if (kv.Value > bestCnt) { bestCnt = kv.Value; bestK = kv.Key; }
					double bgR = bestK >= 0 ? (double)sR[bestK] / bestCnt : 120;
					double bgG = bestK >= 0 ? (double)sG[bestK] / bestCnt : 140;
					double bgB = bestK >= 0 ? (double)sB[bestK] / bestCnt : 165;
					double bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
					double bgSum = bgR + bgG + bgB + 18.0;
					double bgCr = bgR / bgSum, bgCg = bgG / bgSum, bgCb = bgB / bgSum;

					// 2. 计算全图统一显著性得分 S(x,y) = RGB感知色差 + 归一化色度差（暗景放大器）+ 局部纹理梯度
					double[] score = new double[cw * ch];
					var topScores = new List<double>();
					for (int py = 0; py < ch; py++)
					{
						int row = py * stride;
						int rowUp = Math.Max(0, py - 1) * stride;
						int rowDn = Math.Min(ch - 1, py + 1) * stride;
						for (int px = 0; px < cw; px++)
						{
							int off = row + px * 4;
							int b = buf[off], g = buf[off + 1], r = buf[off + 2];
							double luma = 0.299 * r + 0.587 * g + 0.114 * b;
							int maxC = Math.Max(r, Math.Max(g, b)), minC = Math.Min(r, Math.Min(g, b));
							double sat = maxC > 0 ? (double)(maxC - minC) / maxC : 0;

							double dr = r - bgR, dg = g - bgG, db = b - bgB;
							double rgbDist = Math.Sqrt(2.0 * dr * dr + 4.0 * dg * dg + 3.0 * db * db) / 3.0;

							// 归一化色度差：即使在暗夜低亮度下（RGB差仅20），天空深蓝与山峰灰岩的色度差仍极其显著！
							double pSum = r + g + b + 18.0;
							double chromaDist = (Math.Abs(r / pSum - bgCr) + Math.Abs(g / pSum - bgCg) + Math.Abs(b / pSum - bgCb)) * 220.0;

							// 局部梯度（山峰岩石/树叶/建筑有纹理，纯天空接近0）
							int pxL = Math.Max(0, px - 1), pxR = Math.Min(cw - 1, px + 1);
							int oL = row + pxL * 4, oR = row + pxR * 4, oU = rowUp + px * 4, oD = rowDn + px * 4;
							double gx = Math.Abs(buf[oR + 2] - buf[oL + 2]) + Math.Abs(buf[oR + 1] - buf[oL + 1]) + Math.Abs(buf[oR] - buf[oL]);
							double gy = Math.Abs(buf[oD + 2] - buf[oU + 2]) + Math.Abs(buf[oD + 1] - buf[oU + 1]) + Math.Abs(buf[oD] - buf[oU]);
							double grad = (gx + gy) * 0.12;

							double s = rgbDist * 0.85 + chromaDist * 1.15 + Math.Min(25.0, grad);
							score[py * cw + px] = s;
							if (py < topRows && (px & 1) == 0) topScores.Add(s);
						}
					}

					// 3. 用顶部背景的 60 分位值自动标定阈值（即使顶部有部分垂枝也能稳稳落回天空基准）
					double bgP60 = 12.0;
					if (topScores.Count > 10)
					{
						topScores.Sort();
						bgP60 = topScores[(int)(topScores.Count * 0.60)];
					}
					double thLow = Math.Max(14.0, Math.Min(36.0, bgP60 * 1.45 + 6.0));
					double thHigh = thLow + Math.Max(10.0, Math.Min(24.0, bgP60 * 0.55));

					byte[] fgRaw = new byte[cw * ch];
					for (int i = 0; i < cw * ch; i++)
					{
						double s = score[i];
						if (s >= thHigh) fgRaw[i] = 255;
						else if (s > thLow) fgRaw[i] = (byte)Math.Round(255.0 * (s - thLow) / (thHigh - thLow));
					}

					// 4. 从下边缘与上边缘做 BFS 连通域保留，去除孤立噪点/星星，完整保留山峰/人像/建筑/垂枝
					byte[] fg = new byte[cw * ch];
					var visited = new bool[cw * ch];
					var q = new int[cw * ch];
					int qh = 0, qt = 0;
					for (int px = 0; px < cw; px++)
					{
						int bIdx = (ch - 1) * cw + px;
						if (fgRaw[bIdx] > 80 && !visited[bIdx]) { visited[bIdx] = true; q[qt++] = bIdx; }
						int tIdx = px;
						if (fgRaw[tIdx] > 110 && !visited[tIdx]) { visited[tIdx] = true; q[qt++] = tIdx; }
					}
					while (qh < qt)
					{
						int cur = q[qh++];
						fg[cur] = fgRaw[cur];
						int cx = cur % cw, cy = cur / cw;
						if (cx > 0) { int n = cur - 1; if (!visited[n] && fgRaw[n] > 45) { visited[n] = true; q[qt++] = n; } }
						if (cx + 1 < cw) { int n = cur + 1; if (!visited[n] && fgRaw[n] > 45) { visited[n] = true; q[qt++] = n; } }
						if (cy > 0) { int n = cur - cw; if (!visited[n] && fgRaw[n] > 45) { visited[n] = true; q[qt++] = n; } }
						if (cy + 1 < ch) { int n = cur + cw; if (!visited[n] && fgRaw[n] > 45) { visited[n] = true; q[qt++] = n; } }
					}

					// 4. 3x3 抗锯齿平滑 + 反转成 CSS mask-image（白色不透明=显示文字，透明=隐藏被前景遮挡的文字）
					int hiddenCnt = 0;
					for (int py = 0; py < ch; py++)
					{
						int row = py * stride;
						for (int px = 0; px < cw; px++)
						{
							int sum = 0, cnt = 0;
							for (int dy = -1; dy <= 1; dy++)
							{
								int ny = py + dy;
								if (ny < 0 || ny >= ch) continue;
								int nRow = ny * cw;
								for (int dx = -1; dx <= 1; dx++)
								{
									int nx = px + dx;
									if (nx < 0 || nx >= cw) continue;
									sum += fg[nRow + nx]; cnt++;
								}
							}
							byte fgSmooth = (byte)(sum / cnt);
							if (fgSmooth < 45) fgSmooth = 0;
							else if (fgSmooth > 210) fgSmooth = 255;
							byte textKeepAlpha = (byte)(255 - fgSmooth);
							if (fgSmooth > 128) hiddenCnt++;

							int off = row + px * 4;
							buf[off] = 255; buf[off + 1] = 255; buf[off + 2] = 255;
							buf[off + 3] = textKeepAlpha;
						}
					}

					// 安全保护：若文字超过 82% 被遮挡则自动放弃遮罩保证时间清晰可读
					if (hiddenCnt > cw * ch * 0.82 || hiddenCnt < cw * ch * 0.01)
					{
						return new Dictionary<string, object> { { "ok", true }, { "png", "" } };
					}

					Marshal.Copy(buf, 0, bd.Scan0, buf.Length);
				}
				finally { src.UnlockBits(bd); }

				using (var ms = new MemoryStream())
				{
					src.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
					return new Dictionary<string, object> {
						{ "ok", true },
						{ "png", "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()) }
					};
				}
			}
		}
		catch (Exception ex) { return new Dictionary<string, object> { { "ok", false }, { "err", ex.GetType().Name + ": " + ex.Message } }; }
	}

	public static object GetDisks()
	{
		var list = new List<Dictionary<string, object>>();
		foreach (DriveInfo d in DriveInfo.GetDrives())
		{
			try
			{
				if (!d.IsReady || (d.DriveType != DriveType.Fixed && d.DriveType != DriveType.Network)) continue;
				list.Add(new Dictionary<string, object> {
					{ "name", d.Name.TrimEnd('\\') },
					{ "label", d.VolumeLabel ?? "" },
					{ "type", d.DriveType.ToString() },
					{ "total", d.TotalSize },
					{ "free", d.AvailableFreeSpace }
				});
			}
			catch { }
		}
		return new Dictionary<string, object> { { "ok", true }, { "disks", list } };
	}

	public static object SnapForeground(string mode, uint skipPid)
	{
		IntPtr hwnd = GetForegroundWindow();
		if (hwnd == IntPtr.Zero) return new Dictionary<string, object> { { "ok", false }, { "reason", "no-window" } };
		uint pid; GetWindowThreadProcessId(hwnd, out pid);
		if (skipPid != 0 && pid == skipPid) return new Dictionary<string, object> { { "ok", false }, { "reason", "self" } };
		string cls = WindowClass(hwnd);
		if (cls == "Shell_TrayWnd" || cls == "Progman" || cls == "WorkerW") return new Dictionary<string, object> { { "ok", false }, { "reason", "shell" } };
		IntPtr mon = MonitorFromWindow(hwnd, 2);
		var mi = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
		if (!GetMonitorInfo(mon, ref mi)) return new Dictionary<string, object> { { "ok", false }, { "reason", "monitor" } };
		int x = mi.Work.Left, y = mi.Work.Top, w = mi.Work.Right - mi.Work.Left, h = mi.Work.Bottom - mi.Work.Top;
		string m = (mode ?? "").ToLowerInvariant();
		if (m == "max") { ShowWindow(hwnd, 3); return new Dictionary<string, object> { { "ok", true }, { "mode", "max" } }; }
		ShowWindow(hwnd, 9);
		int nx = x, ny = y, nw = w, nh = h;
		if (m == "left") { nw = w / 2; }
		else if (m == "right") { nx = x + w / 2; nw = w - w / 2; }
		else if (m == "top") { nh = h / 2; }
		else if (m == "bottom") { ny = y + h / 2; nh = h - h / 2; }
		else if (m == "center") { nw = (int)(w * 0.72); nh = (int)(h * 0.78); nx = x + (w - nw) / 2; ny = y + (h - nh) / 2; }
		else return new Dictionary<string, object> { { "ok", false }, { "reason", "unknown-mode" } };
		bool ok = SetWindowPos(hwnd, IntPtr.Zero, nx, ny, nw, nh, 0x0004 | 0x0040);
		return new Dictionary<string, object> { { "ok", ok }, { "mode", m } };
	}

	public static object GetKeyboardStatus()
	{
		uint pid;
		uint thread = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
		IntPtr hkl = GetKeyboardLayout(thread);
		int languageId = (int)(hkl.ToInt64() & 0xffff);
		CultureInfo culture;
		try { culture = CultureInfo.GetCultureInfo(languageId); }
		catch { culture = CultureInfo.CurrentCulture; }
		bool chinese = String.Equals(culture.TwoLetterISOLanguageName, "zh", StringComparison.OrdinalIgnoreCase);
		string compact = chinese ? "中" : culture.TwoLetterISOLanguageName.ToUpperInvariant();
		return new Dictionary<string, object> {
			{ "ok", true },
			{ "label", compact },
			{ "language", culture.NativeName },
			{ "layout", languageId.ToString("x4") },
			{ "caps", (GetKeyState(0x14) & 1) != 0 }
		};
	}

	public static object SwitchKeyboardLayout()
	{
		keybd_event(0x5B, 0, 0, UIntPtr.Zero);
		keybd_event(0x20, 0, 0, UIntPtr.Zero);
		keybd_event(0x20, 0, KEYUP, UIntPtr.Zero);
		keybd_event(0x5B, 0, KEYUP, UIntPtr.Zero);
		return new Dictionary<string, object> { { "ok", true } };
	}

	public static string GetIconPng(string source)
	{
		if (string.IsNullOrEmpty(source)) return "";
		SHFILEINFO info;
		IntPtr pidl = IntPtr.Zero;
		IntPtr imageList = IntPtr.Zero;
		IntPtr icon = IntPtr.Zero;
		try
		{
			bool shellItem = source.StartsWith("shell:", StringComparison.OrdinalIgnoreCase);
			int imageIndex;
			if (shellItem)
			{
				uint attrs;
				int hr = SHParseDisplayName(source, IntPtr.Zero, out pidl, 0, out attrs);
				if (hr < 0 || pidl == IntPtr.Zero) return "";
				IntPtr list = SHGetFileInfo(pidl, 0, out info, (uint)Marshal.SizeOf(typeof(SHFILEINFO)), SHGFI_SYSICONINDEX | SHGFI_PIDL);
				if (list == IntPtr.Zero) return "";
				imageIndex = info.iIcon;
			}
			else
			{
				if (!File.Exists(source) && !Directory.Exists(source)) return "";
				IntPtr list = SHGetFileInfo(source, 0, out info, (uint)Marshal.SizeOf(typeof(SHFILEINFO)), SHGFI_SYSICONINDEX);
				if (list == IntPtr.Zero) return "";
				imageIndex = info.iIcon;
			}

			Guid iid = IID_IImageList;
			if (SHGetImageList(SHIL_JUMBO, ref iid, out imageList) < 0 || imageList == IntPtr.Zero) return "";
			IntPtr vtable = Marshal.ReadIntPtr(imageList);
			IntPtr method = Marshal.ReadIntPtr(vtable, 10 * IntPtr.Size);
			ImageListGetIcon getIcon = (ImageListGetIcon)Marshal.GetDelegateForFunctionPointer(method, typeof(ImageListGetIcon));
			if (getIcon(imageList, imageIndex, 0, out icon) < 0 || icon == IntPtr.Zero) return "";

			using (Icon nativeIcon = Icon.FromHandle(icon))
			using (Bitmap bitmap = nativeIcon.ToBitmap())
			using (MemoryStream stream = new MemoryStream())
			{
				bitmap.Save(stream, ImageFormat.Png);
				return Convert.ToBase64String(stream.ToArray());
			}
		}
		catch { return ""; }
		finally
		{
			if (icon != IntPtr.Zero) DestroyIcon(icon);
			if (imageList != IntPtr.Zero) Marshal.Release(imageList);
			if (pidl != IntPtr.Zero) ILFree(pidl);
		}
	}
}
