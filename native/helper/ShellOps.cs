using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using Microsoft.Win32;

internal static class ShellOps
{
	private static readonly string[] DefaultFsExclude = new string[29]
	{
		"explorer", "cleardock", "glassbar", "wallpaper32", "wallpaper64", "wallpaperservice32", "webwallpaper32", "ui32", "lively", "livelywpf",
		"livelycefsharp", "livelysubprocess", "xiaozhi", "xiaozhidesktop", "xzdesktop", "xzbizhi", "xlwallpaper", "thunderwallpaper", "xunleibizhi", "msiwallpaper",
		"dragoncenterwallpaper", "lumen", "webviewhost", "rainmeter", "deskscapes", "deskscapes8", "bizhi", "upupoo", "upupoowallpaper"
	};

	public static volatile string[] FsExclude = DefaultFsExclude;

	private static readonly string[] DesktopClasses = new string[10] { "Progman", "WorkerW", "SHELLDLL_DefView", "SysListView32", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow", "XamlExplorerHostIslandWindow", "NotifyIconOverflowWindow", "TopLevelWindowForOverflowXamlIsland" };

	public static volatile bool Hidden;

	private static List<N.RECT> savedWork = new List<N.RECT>();

	public static volatile bool AutoHideSet;

	private static IntPtr lastTray;

	private static int lastStateCheck;

	private static int lastWorkCheck;

	public static int Reapplied;

	public static volatile bool FsActive;

	private static readonly Queue<int> fights = new Queue<int>();

	private static int backoffUntil;

	private static long pIdle;

	private static long pKern;

	private static long pUser;

	private static long pNet;

	private static int pNetAt;

	private static string StateFile
	{
		get
		{
			return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "ClearDock", "taskbar-prev-state.txt");
		}
	}

	public static object SetFsExclude(object arr)
	{
		List<string> list = new List<string>(DefaultFsExclude);
		ArrayList arrayList = arr as ArrayList;
		if (arrayList != null)
		{
			foreach (object item in arrayList)
			{
				string text = Convert.ToString(item).Trim().ToLowerInvariant();
				if (text.EndsWith(".exe"))
				{
					text = text.Substring(0, text.Length - 4);
				}
				if (text.Length > 0 && !list.Contains(text))
				{
					list.Add(text);
				}
			}
		}
		FsExclude = list.ToArray();
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "count", list.Count }
		};
	}

	private static bool Excluded(string stem)
	{
		if (stem.Length == 0)
		{
			return false;
		}
		if (stem.Contains("wallpaper") || stem.Contains("壁纸"))
		{
			return true;
		}
		return Array.IndexOf(FsExclude, stem) >= 0;
	}

	private static bool DesktopLayer(IntPtr h)
	{
		IntPtr desktopWindow = N.GetDesktopWindow();
		IntPtr[] array = new IntPtr[4]
		{
			h,
			N.GetAncestor(h, 1u),
			N.GetAncestor(h, 2u),
			N.GetAncestor(h, 3u)
		};
		foreach (IntPtr intPtr in array)
		{
			if (intPtr != IntPtr.Zero && intPtr != desktopWindow && Array.IndexOf(DesktopClasses, N.Class(intPtr)) >= 0)
			{
				return true;
			}
		}
		return false;
	}

	public static Dictionary<string, object> Fullscreen(IntPtr fg)
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object> { { "fs", false } };
		if (fg == IntPtr.Zero)
		{
			return dictionary;
		}
		uint num = N.Pid(fg);
		if (num == Apps.ParentPid)
		{
			dictionary["self"] = true;
			return dictionary;
		}
		string value = N.Class(fg);
		if (DesktopLayer(fg))
		{
			dictionary["why"] = "desktop";
			return dictionary;
		}
		string text = Apps.Stem(Apps.PathOf(num));
		if (Excluded(text))
		{
			dictionary["why"] = "excluded";
			dictionary["proc"] = text;
			return dictionary;
		}
		if (!N.IsWindowVisible(fg) || N.IsIconic(fg))
		{
			return dictionary;
		}
		N.MONITORINFO mi = new N.MONITORINFO
		{
			cbSize = Marshal.SizeOf(typeof(N.MONITORINFO))
		};
		if (!N.GetMonitorInfo(N.MonitorFromWindow(fg, 2u), ref mi))
		{
			return dictionary;
		}
		N.RECT rcMonitor = mi.rcMonitor;
		dictionary["primary"] = (mi.dwFlags & 1) != 0;
		dictionary["proc"] = text;
		int state;
		if (N.SHQueryUserNotificationState(out state) == 0 && state == 3)
		{
			dictionary["fs"] = true;
			dictionary["why"] = "quns3";
			return dictionary;
		}
		N.RECT r;
		if (!N.GetWindowRect(fg, out r))
		{
			return dictionary;
		}
		bool num2 = r.L <= rcMonitor.L && r.T <= rcMonitor.T && r.R >= rcMonitor.R && r.B >= rcMonitor.B;
		bool flag = false;
		int num3 = 0;
		int num4 = 0;
		int num5 = 0;
		int num6 = 0;
		N.RECT r2;
		if (N.GetClientRect(fg, out r2))
		{
			N.POINT p = default(N.POINT);
			if (N.ClientToScreen(fg, ref p))
			{
				num3 = p.X;
				num4 = p.Y;
				num5 = r2.R;
				num6 = r2.B;
				flag = p.X <= rcMonitor.L && p.Y <= rcMonitor.T && p.X + r2.R >= rcMonitor.R && p.Y + r2.B >= rcMonitor.B;
			}
		}
		long style = N.Style(fg);
		bool flag2 = N.IsZoomed(fg);
		dictionary["fs"] = FsRule.IsFullscreen(r.L, r.T, r.R, r.B, num3, num4, num3 + num5, num4 + num6, rcMonitor.L, rcMonitor.T, rcMonitor.R, rcMonitor.B, flag2, style);
		if (num2)
		{
			dictionary["cls"] = value;
			dictionary["pid"] = (long)num;
			dictionary["rect"] = r.L + "," + r.T + "," + r.R + "," + r.B;
			dictionary["mon"] = rcMonitor.L + "," + rcMonitor.T + "," + rcMonitor.R + "," + rcMonitor.B;
			dictionary["client"] = flag;
			dictionary["zoomed"] = flag2;
			dictionary["style"] = "0x" + style.ToString("X8");
		}
		return dictionary;
	}

	public static Dictionary<string, object> CursorState()
	{
		N.CURSORINFO ci = new N.CURSORINFO
		{
			cbSize = Marshal.SizeOf(typeof(N.CURSORINFO))
		};
		bool flag = N.GetCursorInfo(ref ci) && (ci.flags & 1) != 0;
		bool flag2 = false;
		N.RECT r;
		if (N.GetClipCursor(out r))
		{
			int systemMetrics = N.GetSystemMetrics(76);
			int systemMetrics2 = N.GetSystemMetrics(77);
			int systemMetrics3 = N.GetSystemMetrics(78);
			int systemMetrics4 = N.GetSystemMetrics(79);
			flag2 = r.L > systemMetrics || r.T > systemMetrics2 || r.R < systemMetrics + systemMetrics3 || r.B < systemMetrics2 + systemMetrics4;
		}
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "visible", flag },
			{ "clipped", flag2 },
			{
				"x",
				ci.pt.X
			},
			{
				"y",
				ci.pt.Y
			}
		};
	}

	private static List<IntPtr> TaskbarWindows()
	{
		List<IntPtr> list = new List<IntPtr>();
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		if (intPtr != IntPtr.Zero)
		{
			list.Add(intPtr);
		}
		IntPtr intPtr2 = IntPtr.Zero;
		while ((intPtr2 = N.FindWindowEx(IntPtr.Zero, intPtr2, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero)
		{
			list.Add(intPtr2);
		}
		return list;
	}

	private static List<N.MONITORINFO> Monitors()
	{
		List<N.MONITORINFO> list = new List<N.MONITORINFO>();
		N.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr hdc, ref N.RECT rc, IntPtr d)
		{
			N.MONITORINFO mi = new N.MONITORINFO
			{
				cbSize = Marshal.SizeOf(typeof(N.MONITORINFO))
			};
			if (N.GetMonitorInfo(m, ref mi))
			{
				list.Add(mi);
			}
			return true;
		}, IntPtr.Zero);
		return list;
	}

	private static bool Same(N.RECT a, N.RECT b)
	{
		if (a.L == b.L && a.T == b.T && a.R == b.R)
		{
			return a.B == b.B;
		}
		return false;
	}

	private static bool FullWorkArea()
	{
		bool result = false;
		foreach (N.MONITORINFO item in Monitors())
		{
			if (!Same(item.rcWork, item.rcMonitor))
			{
				N.RECT r = item.rcMonitor;
				N.SystemParametersInfo(47u, 0u, ref r, 2u);
				result = true;
			}
		}
		return result;
	}

	private static uint GetBarState(IntPtr tray)
	{
		N.APPBARDATA d = new N.APPBARDATA
		{
			cbSize = Marshal.SizeOf(typeof(N.APPBARDATA)),
			hWnd = tray
		};
		return (uint)N.SHAppBarMessage(4u, ref d);
	}

	private static void SetBarState(IntPtr tray, uint state)
	{
		N.APPBARDATA d = new N.APPBARDATA
		{
			cbSize = Marshal.SizeOf(typeof(N.APPBARDATA)),
			hWnd = tray,
			lParam = (IntPtr)state
		};
		N.SHAppBarMessage(10u, ref d);
	}

	public static Dictionary<string, object> Hide()
	{
		if (!Hidden)
		{
			savedWork.Clear();
			foreach (N.MONITORINFO item in Monitors())
			{
				savedWork.Add(item.rcWork);
			}
		}
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		uint num = 0u;
		if (intPtr != IntPtr.Zero)
		{
			num = GetBarState(intPtr);
			EnsureAutoHide(intPtr, "hide");
		}
		else
		{
			Console.Error.WriteLine("[taskbar] hide requested but Shell_TrayWnd does not exist yet — applied as soon as Explorer creates it");
		}
		Hidden = true;
		backoffUntil = 0;
		fights.Clear();
		lastTray = intPtr;
		Enforce();
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{
				"prevState",
				(long)num
			},
			{ "autohide", AutoHideSet },
			{
				"tray",
				intPtr != IntPtr.Zero
			}
		};
	}

	private static void EnsureAutoHide(IntPtr tray, string why)
	{
		uint barState = GetBarState(tray);
		if ((barState & 1) != 0)
		{
			AutoHideSet = true;
			return;
		}
		try
		{
			if (!File.Exists(StateFile))
			{
				Directory.CreateDirectory(Path.GetDirectoryName(StateFile));
				File.WriteAllText(StateFile, barState.ToString());
			}
		}
		catch
		{
		}
		SetBarState(tray, barState | 1);
		AutoHideSet = true;
		if (why != "hide")
		{
			Console.Error.WriteLine("[taskbar] auto-hide re-applied (" + why + ")");
		}
	}

	public static Dictionary<string, object> State()
	{
		List<IntPtr> list = TaskbarWindows();
		int num = 0;
		foreach (IntPtr item in list)
		{
			if (N.IsWindowVisible(item))
			{
				num++;
			}
		}
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		bool flag = intPtr != IntPtr.Zero && (GetBarState(intPtr) & 1) != 0;
		bool flag2 = true;
		foreach (N.MONITORINFO item2 in Monitors())
		{
			if (!Same(item2.rcWork, item2.rcMonitor))
			{
				flag2 = false;
			}
		}
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "hidden", Hidden },
			{ "trays", list.Count },
			{ "visible", num },
			{ "autohide", flag },
			{ "workFull", flag2 },
			{ "fs", FsActive },
			{ "reapplied", Reapplied },
			{
				"good",
				!Hidden || ((list.Count > 0 && num == 0) & flag)
			}
		};
	}

	public static void Enforce()
	{
		if (!Hidden || FsActive)
		{
			return;
		}
		int tickCount = Environment.TickCount;
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		if (intPtr != IntPtr.Zero && intPtr != lastTray)
		{
			Console.Error.WriteLine("[taskbar] " + ((lastTray == IntPtr.Zero) ? "Shell_TrayWnd appeared" : "Shell_TrayWnd re-created (Explorer restarted)") + " → hiding again");
			lastTray = intPtr;
			Reapplied++;
			EnsureAutoHide(intPtr, "new taskbar");
			lastStateCheck = tickCount;
		}
		else if (intPtr != IntPtr.Zero && tickCount - lastStateCheck > 1000)
		{
			lastStateCheck = tickCount;
			if ((GetBarState(intPtr) & 1) == 0)
			{
				Reapplied++;
				EnsureAutoHide(intPtr, "state was reset");
			}
		}
		foreach (IntPtr item in TaskbarWindows())
		{
			if (N.IsWindowVisible(item))
			{
				N.ShowWindow(item, 0);
			}
		}
		if ((backoffUntil != 0 && tickCount - backoffUntil < 0) || (tickCount - lastWorkCheck < 900 && tickCount - lastWorkCheck >= 0))
		{
			return;
		}
		lastWorkCheck = tickCount;
		if (FullWorkArea())
		{
			fights.Enqueue(tickCount);
			while (fights.Count > 0 && tickCount - fights.Peek() > 10000)
			{
				fights.Dequeue();
			}
			if (fights.Count > 3)
			{
				backoffUntil = tickCount + 30000;
				fights.Clear();
				Console.Error.WriteLine("[taskbar] Explorer keeps reclaiming the work area — backing off 30 s");
			}
		}
	}

	public static Dictionary<string, object> Show()
	{
		Hidden = false;
		lastTray = IntPtr.Zero;
		foreach (IntPtr item in TaskbarWindows())
		{
			N.ShowWindow(item, 8);
		}
		foreach (N.RECT item2 in savedWork)
		{
			N.RECT r = item2;
			N.SystemParametersInfo(47u, 0u, ref r, 2u);
		}
		savedWork.Clear();
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		long num = -1L;
		if (intPtr != IntPtr.Zero)
		{
			uint state = GetBarState(intPtr);
			try
			{
				if (File.Exists(StateFile))
				{
					uint result;
					if (uint.TryParse(File.ReadAllText(StateFile).Trim(), out result))
					{
						state = result;
						num = result;
					}
					File.Delete(StateFile);
				}
			}
			catch
			{
			}
			SetBarState(intPtr, state);
		}
		AutoHideSet = false;
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "restoredState", num }
		};
	}

	public static Dictionary<string, object> LegacyRestore(int si)
	{
		bool flag = false;
		try
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StuckRects3", true))
			{
				byte[] array = ((registryKey == null) ? null : (registryKey.GetValue("Settings") as byte[]));
				if (array != null && array.Length > 8 && array[8] == 254)
				{
					array[8] = 2;
					registryKey.SetValue("Settings", array, RegistryValueKind.Binary);
					flag = true;
				}
			}
			using (RegistryKey registryKey2 = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", true))
			{
				if (registryKey2 != null && si >= 0)
				{
					if (si == 0)
					{
						registryKey2.DeleteValue("TaskbarSi", false);
					}
					else
					{
						registryKey2.SetValue("TaskbarSi", si, RegistryValueKind.DWord);
					}
				}
			}
		}
		catch
		{
		}
		foreach (IntPtr item in TaskbarWindows())
		{
			N.ShowWindow(item, 8);
		}
		IntPtr intPtr = N.FindWindow("Shell_TrayWnd", null);
		if (intPtr != IntPtr.Zero)
		{
			N.APPBARDATA d = new N.APPBARDATA
			{
				cbSize = Marshal.SizeOf(typeof(N.APPBARDATA)),
				hWnd = intPtr,
				lParam = (IntPtr)2
			};
			N.SHAppBarMessage(10u, ref d);
		}
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "changed", flag }
		};
	}

	private static long pNetUp;
	private static volatile int cachedGpu = -1;
	private static volatile int cachedGpuTemp = -1;
	private static volatile int cachedCpuTemp = -1;
	private static int lastHwPollTick = 0;
	private static int hwPolling = 0;

	private static void TriggerHwTempPoll()
	{
		int now = Environment.TickCount;
		if (lastHwPollTick != 0 && unchecked(now - lastHwPollTick) < 3500) return;
		if (System.Threading.Interlocked.CompareExchange(ref hwPolling, 1, 0) != 0) return;
		lastHwPollTick = now;
		System.Threading.ThreadPool.QueueUserWorkItem(_ =>
		{
			try
			{
				// 1. NVIDIA GPU 占用与温度（nvidia-smi，极快且准确）
				try
				{
					var psi = new System.Diagnostics.ProcessStartInfo("nvidia-smi", "--query-gpu=utilization.gpu,temperature.gpu --format=csv,noheader,nounits")
					{
						UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
					};
					using (var p = System.Diagnostics.Process.Start(psi))
					{
						if (p != null)
						{
							string line = p.StandardOutput.ReadLine();
							p.WaitForExit(1500);
							if (!string.IsNullOrEmpty(line))
							{
								string[] parts = line.Split(',');
								if (parts.Length >= 2)
								{
									double u, t;
									if (double.TryParse(parts[0].Trim(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out u))
										cachedGpu = Math.Max(0, Math.Min(100, (int)Math.Round(u)));
									if (double.TryParse(parts[1].Trim(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out t))
										cachedGpuTemp = (int)Math.Round(t);
								}
							}
						}
					}
				}
				catch { }
				// 2. CPU 温度（尝试 WMI MSAcpi_ThermalZoneTemperature，部分主板需管理员/驱动，不可用时保持 -1）
				try
				{
					var psi2 = new System.Diagnostics.ProcessStartInfo("wmic", "/namespace:\\\\root\\wmi PATH MSAcpi_ThermalZoneTemperature get CurrentTemperature /value")
					{
						UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
					};
					using (var p2 = System.Diagnostics.Process.Start(psi2))
					{
						if (p2 != null)
						{
							string all = p2.StandardOutput.ReadToEnd();
							p2.WaitForExit(1200);
							foreach (string ln in (all ?? "").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
							{
								if (ln.StartsWith("CurrentTemperature=", StringComparison.OrdinalIgnoreCase))
								{
									int dk;
									if (int.TryParse(ln.Substring(19).Trim(), out dk) && dk > 2732 && dk < 4000)
									{
										cachedCpuTemp = (int)Math.Round((dk - 2732) / 10.0);
										break;
									}
								}
							}
						}
					}
				}
				catch { }
			}
			finally { System.Threading.Interlocked.Exchange(ref hwPolling, 0); }
		});
	}

	public static Dictionary<string, object> Stats()
	{
		TriggerHwTempPoll();
		int val = 0;
		long idle;
		long kernel;
		long user;
		if (N.GetSystemTimes(out idle, out kernel, out user))
		{
			long num = idle - pIdle;
			long num2 = kernel - pKern + (user - pUser);
			if (pKern != 0L && num2 > 0)
			{
				val = (int)Math.Round(100.0 * (double)(num2 - num) / (double)num2);
			}
			pIdle = idle;
			pKern = kernel;
			pUser = user;
		}
		N.MEMORYSTATUSEX m = new N.MEMORYSTATUSEX
		{
			dwLength = (uint)Marshal.SizeOf(typeof(N.MEMORYSTATUSEX))
		};
		int num3 = (int)(N.GlobalMemoryStatusEx(ref m) ? m.dwMemoryLoad : 0);
		long netDown = 0L, netUp = 0L;
		try
		{
			long sumRx = 0L, sumTx = 0L;
			NetworkInterface[] allNetworkInterfaces = NetworkInterface.GetAllNetworkInterfaces();
			foreach (NetworkInterface networkInterface in allNetworkInterfaces)
			{
				if (networkInterface.OperationalStatus == OperationalStatus.Up && networkInterface.NetworkInterfaceType != NetworkInterfaceType.Loopback)
				{
					var st = networkInterface.GetIPv4Statistics();
					sumRx += st.BytesReceived;
					sumTx += st.BytesSent;
				}
			}
			int tickCount = Environment.TickCount;
			if (pNetAt != 0 && tickCount > pNetAt)
			{
				long dt = tickCount - pNetAt;
				netDown = Math.Max(0L, (sumRx - pNet) * 1000 / dt);
				netUp = Math.Max(0L, (sumTx - pNetUp) * 1000 / dt);
			}
			pNet = sumRx;
			pNetUp = sumTx;
			pNetAt = tickCount;
		}
		catch
		{
		}
		return new Dictionary<string, object>
		{
			{ "cpu", Math.Max(0, Math.Min(100, val)) },
			{ "cpuTemp", cachedCpuTemp },
			{ "mem", num3 },
			{ "gpu", cachedGpu },
			{ "gpuTemp", cachedGpuTemp },
			{ "net", netDown },
			{ "netDown", netDown },
			{ "netUp", netUp }
		};
	}

	public static Dictionary<string, object> Net()
	{
		try
		{
			NetworkInterface[] allNetworkInterfaces = NetworkInterface.GetAllNetworkInterfaces();
			foreach (NetworkInterface networkInterface in allNetworkInterfaces)
			{
				if (networkInterface.OperationalStatus != OperationalStatus.Up)
				{
					continue;
				}
				IPInterfaceProperties iPProperties = networkInterface.GetIPProperties();
				bool flag = false;
				foreach (GatewayIPAddressInformation gatewayAddress in iPProperties.GatewayAddresses)
				{
					if (gatewayAddress.Address.AddressFamily == AddressFamily.InterNetwork && !gatewayAddress.Address.Equals(IPAddress.Any))
					{
						flag = true;
					}
				}
				if (flag)
				{
					string value = ((networkInterface.Name.Length > 20) ? networkInterface.Name.Substring(0, 20) : networkInterface.Name);
					return new Dictionary<string, object>
					{
						{ "connected", true },
						{
							"wifi",
							networkInterface.NetworkInterfaceType == NetworkInterfaceType.Wireless80211
						},
						{ "name", value }
					};
				}
			}
		}
		catch
		{
		}
		return new Dictionary<string, object>
		{
			{ "connected", false },
			{ "wifi", false }
		};
	}

	public static Dictionary<string, object> Battery()
	{
		N.SYSTEM_POWER_STATUS s;
		if (!N.GetSystemPowerStatus(out s) || (s.BatteryFlag & 0x80) != 0 || s.BatteryLifePercent == byte.MaxValue)
		{
			return new Dictionary<string, object> { { "present", false } };
		}
		return new Dictionary<string, object>
		{
			{ "present", true },
			{
				"level",
				(int)s.BatteryLifePercent
			},
			{
				"online",
				s.ACLineStatus == 1
			}
		};
	}
}
