using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

internal static class N
{
	public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);

	public struct POINT
	{
		public int X;

		public int Y;
	}

	public struct WINDOWPLACEMENT
	{
		public int length;

		public int flags;

		public int showCmd;

		public POINT ptMin;

		public POINT ptMax;

		public RECT rcNormal;
	}

	public struct CURSORINFO
	{
		public int cbSize;

		public int flags;

		public IntPtr hCursor;

		public POINT pt;
	}

	public delegate bool MonitorEnumProc(IntPtr m, IntPtr hdc, ref RECT r, IntPtr d);

	public struct RECT
	{
		public int L;

		public int T;

		public int R;

		public int B;

		public int W
		{
			get
			{
				return R - L;
			}
		}

		public int H
		{
			get
			{
				return B - T;
			}
		}
	}

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	public struct MONITORINFO
	{
		public int cbSize;

		public RECT rcMonitor;

		public RECT rcWork;

		public uint dwFlags;
	}

	public struct APPBARDATA
	{
		public int cbSize;

		public IntPtr hWnd;

		public uint uCallbackMessage;

		public uint uEdge;

		public RECT rc;

		public IntPtr lParam;
	}

	public struct MEMORYSTATUSEX
	{
		public uint dwLength;

		public uint dwMemoryLoad;

		public ulong total;

		public ulong avail;

		public ulong totalPage;

		public ulong availPage;

		public ulong totalVirt;

		public ulong availVirt;

		public ulong availExt;
	}

	public struct SYSTEM_POWER_STATUS
	{
		public byte ACLineStatus;

		public byte BatteryFlag;

		public byte BatteryLifePercent;

		public byte SystemStatusFlag;

		public int BatteryLifeTime;

		public int BatteryFullLifeTime;
	}

	public struct PROPERTYKEY
	{
		public Guid fmtid;

		public int pid;
	}

	public struct PROPVARIANT
	{
		public ushort vt;

		public ushort r1;

		public ushort r2;

		public ushort r3;

		public IntPtr p;

		public IntPtr p2;
	}

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	private struct PROCESSENTRY32W
	{
		public uint dwSize;

		public uint cntUsage;

		public uint th32ProcessID;

		public IntPtr th32DefaultHeapID;

		public uint th32ModuleID;

		public uint cntThreads;

		public uint th32ParentProcessID;

		public int pcPriClassBase;

		public uint dwFlags;

		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
		public string szExeFile;
	}

	public struct ProcInfo
	{
		public string image;

		public uint ppid;
	}

	public const int GWL_STYLE = -16;

	public const int GWL_EXSTYLE = -20;

	public const long WS_CAPTION = 12582912L;

	public const long WS_THICKFRAME = 262144L;

	public const long WS_CHILD = 1073741824L;

	public const long WS_EX_TOOLWINDOW = 128L;

	public const long WS_EX_APPWINDOW = 262144L;

	public const long WS_EX_NOACTIVATE = 134217728L;

	[DllImport("user32.dll")]
	public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);

	[DllImport("user32.dll")]
	public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc cb, IntPtr l);

	[DllImport("user32.dll")]
	public static extern bool IsWindowVisible(IntPtr h);

	[DllImport("user32.dll")]
	public static extern bool IsWindow(IntPtr h);

	[DllImport("user32.dll")]
	public static extern bool GetWindowDisplayAffinity(IntPtr h, out uint affinity);

	[DllImport("user32.dll")]
	public static extern bool IsIconic(IntPtr h);

	[DllImport("user32.dll")]
	public static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT wp);

	[DllImport("dwmapi.dll")]
	public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);

	[DllImport("user32.dll")]
	public static extern bool IsZoomed(IntPtr h);

	[DllImport("user32.dll")]
	public static extern IntPtr GetWindow(IntPtr h, uint cmd);

	[DllImport("user32.dll")]
	public static extern IntPtr GetAncestor(IntPtr h, uint flags);

	[DllImport("user32.dll")]
	public static extern IntPtr GetDesktopWindow();

	[DllImport("user32.dll")]
	public static extern bool GetClientRect(IntPtr h, out RECT r);

	[DllImport("user32.dll")]
	public static extern bool ClientToScreen(IntPtr h, ref POINT p);

	[DllImport("user32.dll")]
	public static extern bool GetCursorInfo(ref CURSORINFO ci);

	[DllImport("user32.dll")]
	public static extern bool GetClipCursor(out RECT r);

	[DllImport("user32.dll")]
	public static extern int GetSystemMetrics(int i);

	[DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
	public static extern IntPtr GetWindowLongPtr(IntPtr h, int idx);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);

	[DllImport("user32.dll")]
	public static extern int GetWindowTextLength(IntPtr h);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);

	[DllImport("user32.dll")]
	public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

	[DllImport("user32.dll")]
	public static extern IntPtr GetForegroundWindow();

	[DllImport("user32.dll")]
	public static extern bool SetForegroundWindow(IntPtr h);

	[DllImport("user32.dll")]
	public static extern bool BringWindowToTop(IntPtr h);

	[DllImport("user32.dll")]
	public static extern bool ShowWindow(IntPtr h, int cmd);

	[DllImport("user32.dll")]
	public static extern bool ShowWindowAsync(IntPtr h, int cmd);

	[DllImport("user32.dll")]
	public static extern void SwitchToThisWindow(IntPtr h, bool alt);

	[DllImport("user32.dll")]
	public static extern bool AttachThreadInput(uint a, uint b, bool attach);

	[DllImport("kernel32.dll")]
	public static extern uint GetCurrentThreadId();

	[DllImport("user32.dll")]
	public static extern bool AllowSetForegroundWindow(int pid);

	[DllImport("user32.dll")]
	public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

	[DllImport("user32.dll")]
	public static extern bool GetWindowRect(IntPtr h, out RECT r);

	[DllImport("user32.dll")]
	public static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);

	[DllImport("user32.dll")]
	public static extern IntPtr MonitorFromRect(ref RECT r, uint flags);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);

	[DllImport("user32.dll")]
	public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc cb, IntPtr d);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	public static extern IntPtr FindWindow(string cls, string title);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);

	[DllImport("user32.dll")]
	public static extern bool SystemParametersInfo(uint action, uint param, ref RECT r, uint winIni);

	[DllImport("user32.dll")]
	public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr res);

	[DllImport("user32.dll")]
	public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);

	[DllImport("user32.dll")]
	public static extern IntPtr GetClassLongPtr(IntPtr h, int idx);

	[DllImport("user32.dll")]
	public static extern bool DestroyIcon(IntPtr h);

	[DllImport("shell32.dll")]
	public static extern int SHQueryUserNotificationState(out int state);

	[DllImport("shell32.dll")]
	public static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	public static extern int SHDefExtractIcon(string file, int idx, uint flags, out IntPtr large, out IntPtr small, uint size);

	[DllImport("shell32.dll")]
	public static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);

	[DllImport("dwmapi.dll")]
	public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);

	[DllImport("kernel32.dll")]
	public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);

	[DllImport("kernel32.dll")]
	public static extern bool CloseHandle(IntPtr h);

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
	public static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder sb, ref int size);

	[DllImport("kernel32.dll")]
	public static extern bool ProcessIdToSessionId(uint pid, out uint session);

	[DllImport("kernel32.dll")]
	public static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

	[DllImport("kernel32.dll")]
	public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);

	[DllImport("kernel32.dll")]
	public static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS s);

	[DllImport("ole32.dll")]
	public static extern int PropVariantClear(ref PROPVARIANT pv);

	public static string Text(IntPtr h)
	{
		int windowTextLength = GetWindowTextLength(h);
		if (windowTextLength <= 0)
		{
			return "";
		}
		StringBuilder stringBuilder = new StringBuilder(windowTextLength + 2);
		GetWindowText(h, stringBuilder, stringBuilder.Capacity);
		return stringBuilder.ToString();
	}

	public static string Class(IntPtr h)
	{
		StringBuilder stringBuilder = new StringBuilder(256);
		GetClassName(h, stringBuilder, 256);
		return stringBuilder.ToString();
	}

	public static uint Pid(IntPtr h)
	{
		uint pid;
		GetWindowThreadProcessId(h, out pid);
		return pid;
	}

	public static long Style(IntPtr h)
	{
		return GetWindowLongPtr(h, -16).ToInt64();
	}

	public static long ExStyle(IntPtr h)
	{
		return GetWindowLongPtr(h, -20).ToInt64();
	}

	public static bool Cloaked(IntPtr h)
	{
		int val;
		if (DwmGetWindowAttribute(h, 14, out val, 4) == 0)
		{
			return val != 0;
		}
		return false;
	}

	public static string ProcPath(uint pid)
	{
		IntPtr intPtr = OpenProcess(4096u, false, pid);
		if (intPtr == IntPtr.Zero)
		{
			return "";
		}
		try
		{
			StringBuilder stringBuilder = new StringBuilder(1024);
			int size = stringBuilder.Capacity;
			return QueryFullProcessImageName(intPtr, 0u, stringBuilder, ref size) ? stringBuilder.ToString() : "";
		}
		finally
		{
			CloseHandle(intPtr);
		}
	}

	[DllImport("kernel32.dll")]
	public static extern bool GetProcessTimes(IntPtr h, out long create, out long exit, out long kernel, out long user);

	public static string ProcPathAndStart(uint pid, out long created)
	{
		created = 0L;
		IntPtr intPtr = OpenProcess(4096u, false, pid);
		if (intPtr == IntPtr.Zero)
		{
			return "";
		}
		try
		{
			long exit;
			long kernel;
			long user;
			if (!GetProcessTimes(intPtr, out created, out exit, out kernel, out user))
			{
				created = 0L;
			}
			StringBuilder stringBuilder = new StringBuilder(1024);
			int size = stringBuilder.Capacity;
			return QueryFullProcessImageName(intPtr, 0u, stringBuilder, ref size) ? stringBuilder.ToString() : "";
		}
		finally
		{
			CloseHandle(intPtr);
		}
	}

	public static long ProcStart(uint pid)
	{
		IntPtr intPtr = OpenProcess(4096u, false, pid);
		if (intPtr == IntPtr.Zero)
		{
			return 0L;
		}
		try
		{
			long create;
			long exit;
			long kernel;
			long user;
			return GetProcessTimes(intPtr, out create, out exit, out kernel, out user) ? create : 0;
		}
		finally
		{
			CloseHandle(intPtr);
		}
	}

	[DllImport("kernel32.dll", SetLastError = true)]
	private static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
	private static extern bool Process32FirstW(IntPtr snap, ref PROCESSENTRY32W e);

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
	private static extern bool Process32NextW(IntPtr snap, ref PROCESSENTRY32W e);

	public static Dictionary<uint, ProcInfo> ProcSnapshot()
	{
		Dictionary<uint, ProcInfo> dictionary = new Dictionary<uint, ProcInfo>();
		IntPtr intPtr = CreateToolhelp32Snapshot(2u, 0u);
		if (intPtr == IntPtr.Zero || intPtr == new IntPtr(-1))
		{
			return dictionary;
		}
		try
		{
			PROCESSENTRY32W e = new PROCESSENTRY32W
			{
				dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W))
			};
			if (Process32FirstW(intPtr, ref e))
			{
				do
				{
					dictionary[e.th32ProcessID] = new ProcInfo
					{
						image = (e.szExeFile ?? ""),
						ppid = e.th32ParentProcessID
					};
				}
				while (Process32NextW(intPtr, ref e));
			}
		}
		finally
		{
			CloseHandle(intPtr);
		}
		return dictionary;
	}

	public static string KnownFolder(Guid g)
	{
		IntPtr path;
		if (SHGetKnownFolderPath(g, 0u, IntPtr.Zero, out path) != 0)
		{
			return null;
		}
		try
		{
			return Marshal.PtrToStringUni(path);
		}
		finally
		{
			Marshal.FreeCoTaskMem(path);
		}
	}
}
