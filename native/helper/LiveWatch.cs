using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

internal static class LiveWatch
{
	static UserNotificationListener listener;
	static volatile bool notifyOk = false;
	static volatile bool started = false;
	static volatile bool suppressToast = false;
	static readonly object initLock = new object();

	public static void Start()
	{
		if (started) return;
		started = true;
		var th = new Thread(WatchLoop) { IsBackground = true, Name = "live-watch" };
		th.Start();
		var sup = new Thread(SuppressLoop) { IsBackground = true, Name = "toast-suppress" };
		sup.Start();
	}

	public static object SetSuppressToast(bool on)
	{
		suppressToast = on;
		return new Dictionary<string, object> { { "ok", true }, { "suppress", suppressToast } };
	}

	public static object Dismiss(uint id)
	{
		try { if (notifyOk && listener != null) { listener.RemoveNotification(id); return true; } } catch { }
		return false;
	}

	public static object MicCmd(string op)
	{
		try
		{
			bool? cur = MicMuted();
			bool target = op == "on" ? false : op == "off" ? true : !(cur ?? false);
			SetMicMuted(target);
			var act = ActivityDict();
			Program.Send(new Dictionary<string, object> { { "ev", "live.activity" }, { "d", act } });
			return act;
		}
		catch (Exception ex) { return new Dictionary<string, object> { { "error", ex.Message } }; }
	}

	static void InitNotify()
	{
		lock (initLock)
		{
			try
			{
				listener = UserNotificationListener.Current;
				UserNotificationListenerAccessStatus st = listener.GetAccessStatus();
				if (st == UserNotificationListenerAccessStatus.Unspecified) st = Await(listener.RequestAccessAsync());
				notifyOk = st == UserNotificationListenerAccessStatus.Allowed;
				Program.Send(new Dictionary<string, object> {
					{ "ev", "live.status" },
					{ "d", new Dictionary<string, object> { { "ok", notifyOk }, { "access", st.ToString() } } }
				});
			}
			catch (Exception ex)
			{
				notifyOk = false;
				Program.Send(new Dictionary<string, object> {
					{ "ev", "live.status" },
					{ "d", new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } } }
				});
			}
		}
	}

	public static T Await<T>(Windows.Foundation.IAsyncOperation<T> op, int timeoutMs = 15000)
	{
		var sw = Stopwatch.StartNew();
		while (op.Status == Windows.Foundation.AsyncStatus.Started)
		{
			if (sw.ElapsedMilliseconds > timeoutMs) { op.Cancel(); throw new TimeoutException("WinRT async timeout"); }
			Thread.Sleep(8);
		}
		if (op.Status == Windows.Foundation.AsyncStatus.Error) throw new Exception("WinRT async error 0x" + op.ErrorCode.HResult.ToString("x8"));
		if (op.Status == Windows.Foundation.AsyncStatus.Canceled) throw new OperationCanceledException();
		return op.GetResults();
	}

	public static T AwaitProgress<T, P>(Windows.Foundation.IAsyncOperationWithProgress<T, P> op, int timeoutMs = 15000)
	{
		var sw = Stopwatch.StartNew();
		while (op.Status == Windows.Foundation.AsyncStatus.Started)
		{
			if (sw.ElapsedMilliseconds > timeoutMs) { op.Cancel(); throw new TimeoutException("WinRT async timeout"); }
			Thread.Sleep(8);
		}
		if (op.Status == Windows.Foundation.AsyncStatus.Error) throw new Exception("WinRT async error 0x" + op.ErrorCode.HResult.ToString("x8"));
		if (op.Status == Windows.Foundation.AsyncStatus.Canceled) throw new OperationCanceledException();
		return op.GetResults();
	}

	static List<Dictionary<string, object>> Snapshot()
	{
		var list = new List<Dictionary<string, object>>();
		foreach (UserNotification n in Await(listener.GetNotificationsAsync(NotificationKinds.Toast)))
		{
			string app = "", aumid = "", title = "", body = "";
			try { app = n.AppInfo.DisplayInfo.DisplayName ?? ""; } catch { }
			try { aumid = n.AppInfo.AppUserModelId ?? ""; } catch { }
			try
			{
				NotificationBinding b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric);
				if (b != null)
				{
					var texts = new List<string>();
					foreach (AdaptiveNotificationText t in b.GetTextElements())
						if (!String.IsNullOrEmpty(t.Text)) texts.Add(t.Text);
					if (texts.Count > 0) title = texts[0];
					if (texts.Count > 1) body = String.Join("\n", texts.GetRange(1, texts.Count - 1).ToArray());
				}
			}
			catch { }
			list.Add(new Dictionary<string, object> {
				{ "id", n.Id },
				{ "time", n.CreationTime.ToUnixTimeMilliseconds() },
				{ "app", app },
				{ "aumid", aumid },
				{ "title", title },
				{ "body", body }
			});
		}
		return list;
	}

	static void WatchLoop()
	{
		InitNotify();
		var known = new HashSet<uint>();
		bool first = true;
		string lastActSig = "";
		int tick = 0;
		while (true)
		{
			if (notifyOk)
			{
				try
				{
					var now = Snapshot();
					var ids = new HashSet<uint>();
					foreach (var n in now)
					{
						uint id = Convert.ToUInt32(n["id"]);
						ids.Add(id);
						if (!known.Add(id)) continue;
						if (!first) Program.Send(new Dictionary<string, object> { { "ev", "live.notify" }, { "d", n } });
					}
					foreach (uint id in new List<uint>(known))
					{
						if (!ids.Contains(id))
						{
							known.Remove(id);
							Program.Send(new Dictionary<string, object> { { "ev", "live.notifyRemoved" }, { "d", new Dictionary<string, object> { { "id", id } } } });
						}
					}
					first = false;
				}
				catch { }
			}
			if (tick % 6 == 0)
			{
				try
				{
					var act = ActivityDict();
					string sig = String.Join(",", ((List<string>)act["mic"]).ToArray()) + "|" +
					             String.Join(",", ((List<string>)act["cam"]).ToArray()) + "|" +
					             String.Join(",", ((List<string>)act["rec"]).ToArray()) + "|" +
					             Convert.ToString(act["micMuted"]);
					if (sig != lastActSig)
					{
						lastActSig = sig;
						Program.Send(new Dictionary<string, object> { { "ev", "live.activity" }, { "d", act } });
					}
				}
				catch { }
			}
			tick++;
			Thread.Sleep(300);
		}
	}

	// 压制 Windows 原生右下角 Toast 横幅弹窗（不影响通知中心，不修改系统全局通知开关）
	[DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
	[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder sb, int max);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int max);
	[DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
	[DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
	[DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
	[UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
	[StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }

	[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);

	static void SuppressLoop()
	{
		while (true)
		{
			if (!suppressToast) { Thread.Sleep(400); continue; }
			try
			{
				int sw = GetSystemMetrics(0), sh = GetSystemMetrics(1);
				EnumWindows((IntPtr hwnd, IntPtr _) =>
				{
					if (!IsWindowVisible(hwnd)) return true;
					var cls = new StringBuilder(64);
					GetClassName(hwnd, cls, cls.Capacity);
					string c = cls.ToString();
					if (c != "Windows.UI.Core.CoreWindow") return true;
					uint pid = 0; GetWindowThreadProcessId(hwnd, out pid);
					string exe = pid != 0 ? (ImagePath((int)pid) ?? "") : "";
					if (!exe.EndsWith("ShellExperienceHost.exe", StringComparison.OrdinalIgnoreCase)) return true;
					RECT r;
					if (GetWindowRect(hwnd, out r))
					{
						int w = r.R - r.L, h = r.B - r.T;
						// Win11 右下角 Toast 弹窗固定来自 ShellExperienceHost.exe，尺寸 260~480 x 60~420 且贴右下角
						if (w >= 240 && w <= 480 && h >= 56 && h <= 420 && r.R >= sw - 120 && r.B >= sh - 480)
							ShowWindow(hwnd, 0 /* SW_HIDE */);
					}
					return true;
				}, IntPtr.Zero);
			}
			catch { }
			Thread.Sleep(50);
		}
	}

	// 麦克风 / 摄像头 / 录屏
	static List<string> CapabilityInUse(string capability)
	{
		var users = new List<string>();
		string root = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\" + capability;
		using (RegistryKey key = Registry.CurrentUser.OpenSubKey(root))
		{
			if (key == null) return users;
			foreach (string sub in key.GetSubKeyNames())
			{
				if (sub == "NonPackaged")
				{
					using (RegistryKey np = key.OpenSubKey(sub))
						if (np != null) foreach (string exe in np.GetSubKeyNames()) using (RegistryKey k = np.OpenSubKey(exe)) if (InUse(k)) users.Add(Path.GetFileNameWithoutExtension(exe.Replace('#', '\\')));
				}
				else using (RegistryKey k = key.OpenSubKey(sub)) if (InUse(k)) users.Add(sub.Split('_')[0]);
			}
		}
		return users;
	}

	static bool InUse(RegistryKey k)
	{
		if (k == null) return false;
		object start = k.GetValue("LastUsedTimeStart"), stop = k.GetValue("LastUsedTimeStop");
		return start != null && stop != null && Convert.ToInt64(stop) == 0 && Convert.ToInt64(start) > 0;
	}

	static readonly string[] Recorders = { "obs64", "obs32", "obs", "bdcam", "bandicam", "CamtasiaRecorder", "Captura", "ScreenToGif", "EVCapture", "ApowerREC", "oCam" };

	static bool IsObsProcessName(string name)
	{
		return string.Equals(name, "obs64", StringComparison.OrdinalIgnoreCase)
			|| string.Equals(name, "obs32", StringComparison.OrdinalIgnoreCase)
			|| string.Equals(name, "obs", StringComparison.OrdinalIgnoreCase);
	}

	// 读取 OBS 实时会话日志，仅当处于 Recording Start / Streaming Start 尚未 Stop 时才判定正在录屏
	static bool ObsIsActivelyRecording(Process proc)
	{
		try
		{
			string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obs-studio", "logs");
			if (!Directory.Exists(dir)) return false;
			string[] files = Directory.GetFiles(dir, "*.txt");
			if (files.Length == 0) return false;
			string latest = null;
			DateTime latestTime = DateTime.MinValue;
			for (int i = 0; i < files.Length; i++)
			{
				DateTime t = File.GetLastWriteTimeUtc(files[i]);
				if (t > latestTime) { latestTime = t; latest = files[i]; }
			}
			if (latest == null) return false;
			try
			{
				DateTime procStart = proc.StartTime.ToUniversalTime();
				if (latestTime < procStart.AddSeconds(-10)) return false;
			}
			catch { }
			string text;
			using (FileStream fs = new FileStream(latest, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
			{
				long start = Math.Max(0, fs.Length - 65536);
				fs.Seek(start, SeekOrigin.Begin);
				using (StreamReader sr = new StreamReader(fs, Encoding.UTF8, true))
				{
					text = sr.ReadToEnd();
				}
			}
			int recStart = text.LastIndexOf("==== Recording Start", StringComparison.OrdinalIgnoreCase);
			int recStop = text.LastIndexOf("==== Recording Stop", StringComparison.OrdinalIgnoreCase);
			if (recStart >= 0 && recStart > recStop) return true;
			int strStart = text.LastIndexOf("==== Streaming Start", StringComparison.OrdinalIgnoreCase);
			int strStop = text.LastIndexOf("==== Streaming Stop", StringComparison.OrdinalIgnoreCase);
			if (strStart >= 0 && strStart > strStop) return true;
		}
		catch { }
		return false;
	}

	public static Dictionary<string, object> ActivityDict()
	{
		List<string> mic = CapabilityInUse("microphone"), cam = CapabilityInUse("webcam"), rec = new List<string>();
		bool obsAdded = false;
		foreach (string r in Recorders)
		{
			Process[] ps = Process.GetProcessesByName(r);
			if (ps.Length > 0)
			{
				if (IsObsProcessName(r))
				{
					if (!obsAdded && ObsIsActivelyRecording(ps[0])) { rec.Add("OBS"); obsAdded = true; }
				}
				else
				{
					rec.Add(r);
				}
			}
			foreach (var p in ps) p.Dispose();
		}
		bool? muted = null;
		try { muted = MicMuted(); } catch { }
		return new Dictionary<string, object> {
			{ "mic", mic },
			{ "cam", cam },
			{ "rec", rec },
			{ "micMuted", muted.HasValue ? (object)muted.Value : null }
		};
	}

	static readonly Guid IID_CapVol = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");

	static global::IAudioEndpointVolume CaptureVolume(int role)
	{
		try
		{
			var en = (global::IMMDeviceEnumerator)new global::MMDeviceEnumeratorCo();
			IntPtr devPtr;
			if (en.GetDefaultAudioEndpoint(1, role, out devPtr) != 0 || devPtr == IntPtr.Zero) return null;
			using (global::IMMDevice dev = global::IMMDevice.Wrap(devPtr))
			{
				Guid iid = IID_CapVol;
				object o;
				if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null;
				return (global::IAudioEndpointVolume)o;
			}
		}
		catch
		{
			return null;
		}
	}

	public static bool? MicMuted()
	{
		global::IAudioEndpointVolume v = CaptureVolume(2) ?? CaptureVolume(0) ?? CaptureVolume(1);
		if (v == null) return null;
		bool m;
		if (v.GetMute(out m) != 0) return null;
		return m;
	}

	public static void SetMicMuted(bool mute)
	{
		Guid ctx = Guid.Empty;
		foreach (int role in new[] { 0, 1, 2 })
		{
			global::IAudioEndpointVolume v = CaptureVolume(role);
			if (v != null) v.SetMute(mute, ref ctx);
		}
	}

	// 托盘枚举与激活（Windows 11）
	[DllImport("shell32.dll")] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);
	[DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
	[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder name, ref uint size);
	[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
	[DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
	[DllImport("user32.dll")] static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
	[DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int infoClass, ref PBI pbi, int len, out int retLen);
	[StructLayout(LayoutKind.Sequential)] struct PBI { public IntPtr Reserved1, PebBaseAddress, Reserved2_0, Reserved2_1, UniqueProcessId, InheritedFromUniqueProcessId; }

	static string ResolveKnownFolder(string raw)
	{
		if (string.IsNullOrEmpty(raw) || !raw.StartsWith("{")) return raw ?? "";
		int end = raw.IndexOf('}');
		if (end < 0) return raw;
		try
		{
			IntPtr p;
			if (SHGetKnownFolderPath(new Guid(raw.Substring(1, end - 1)), 0, IntPtr.Zero, out p) == 0)
			{
				string folder = Marshal.PtrToStringUni(p); Marshal.FreeCoTaskMem(p);
				return folder + raw.Substring(end + 1);
			}
		}
		catch { }
		return raw;
	}

	static string ImagePath(int pid)
	{
		IntPtr h = OpenProcess(0x1000, false, pid);
		if (h == IntPtr.Zero) return null;
		try { var sb = new StringBuilder(1024); uint n = (uint)sb.Capacity; return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : null; }
		finally { CloseHandle(h); }
	}

	static int ParentPidOf(int pid)
	{
		IntPtr h = OpenProcess(0x1000, false, pid);
		if (h == IntPtr.Zero) return 0;
		try { var pbi = new PBI(); int r; return NtQueryInformationProcess(h, 0, ref pbi, Marshal.SizeOf(pbi), out r) == 0 ? pbi.InheritedFromUniqueProcessId.ToInt32() : 0; }
		finally { CloseHandle(h); }
	}

	public static object TrayList()
	{
		var pidToExe = new Dictionary<int, string>();
		var pidToParent = new Dictionary<int, int>();
		foreach (Process p in Process.GetProcesses())
		{
			try
			{
				string f = ImagePath(p.Id);
				if (f != null) { pidToExe[p.Id] = f; pidToParent[p.Id] = ParentPidOf(p.Id); }
			}
			catch { }
			p.Dispose();
		}
		var running = new Dictionary<string, List<int>>(StringComparer.OrdinalIgnoreCase);
		foreach (var kv in pidToExe)
		{
			int pid = kv.Key; string exe = kv.Value;
			int ppid = pidToParent.ContainsKey(pid) ? pidToParent[pid] : 0;
			string pexe;
			if (ppid != 0 && pidToExe.TryGetValue(ppid, out pexe) && String.Equals(pexe, exe, StringComparison.OrdinalIgnoreCase)) continue;
			List<int> list;
			if (!running.TryGetValue(exe, out list)) { list = new List<int>(); running[exe] = list; }
			list.Add(pid);
		}
		var items = new List<Dictionary<string, object>>();
		var emittedExe = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		using (RegistryKey root = Registry.CurrentUser.OpenSubKey(@"Control Panel\NotifyIconSettings"))
		{
			if (root != null)
				foreach (string id in root.GetSubKeyNames())
					using (RegistryKey k = root.OpenSubKey(id))
					{
						if (k == null) continue;
						string exe = ResolveKnownFolder(Convert.ToString(k.GetValue("ExecutablePath") ?? ""));
						if (exe.Length == 0) continue;
						List<int> pids;
						if (!running.TryGetValue(exe, out pids) || pids.Count == 0) continue;
						if (!emittedExe.Add(exe)) continue;
						string name = Path.GetFileNameWithoutExtension(exe);
						if (String.Equals(name, "explorer", StringComparison.OrdinalIgnoreCase) ||
							String.Equals(name, "MoNotificationUx", StringComparison.OrdinalIgnoreCase) ||
							String.Equals(name, "NVDisplay.Container", StringComparison.OrdinalIgnoreCase)) continue;
						string tip = Convert.ToString(k.GetValue("InitialTooltip") ?? "");
						object promo = k.GetValue("IsPromoted");
						byte[] snap = k.GetValue("IconSnapshot") as byte[];
						string icon = snap != null && snap.Length > 8 ? Convert.ToBase64String(snap) : "";
						bool singleOnly = String.Equals(name, "nvcontainer", StringComparison.OrdinalIgnoreCase) ||
										  String.Equals(name, "Antigravity", StringComparison.OrdinalIgnoreCase) ||
										  String.Equals(name, "Cursor", StringComparison.OrdinalIgnoreCase);
						int count = singleOnly ? 1 : Math.Min(4, pids.Count);
						for (int idx = 0; idx < count; idx++)
						{
							items.Add(new Dictionary<string, object> {
								{ "id", idx == 0 ? id : id + "#" + (idx + 1) },
								{ "exe", exe },
								{ "name", idx == 0 ? name : name + " (" + (idx + 1) + ")" },
								{ "tip", tip },
								{ "pid", pids[idx] },
								{ "promoted", promo != null && Convert.ToInt32(promo) == 1 },
								{ "icon", icon }
							});
						}
					}
		}
		return new Dictionary<string, object> { { "ok", true }, { "items", items } };
	}

	public static object TrayInvoke(string exe, string tip, bool rightClick)
	{
		string stem = Path.GetFileNameWithoutExtension(exe ?? "").ToLowerInvariant();
		string tipKey = (tip ?? "").Split('\n')[0].Trim().ToLowerInvariant();
		var roots = new List<System.Windows.Automation.AutomationElement>();
		var desktop = System.Windows.Automation.AutomationElement.RootElement;
		foreach (string cls in new[] { "Shell_TrayWnd", "TopLevelWindowForOverflowXamlIsland", "NotifyIconOverflowWindow" })
		{
			var el = desktop.FindFirst(System.Windows.Automation.TreeScope.Children, new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ClassNameProperty, cls));
			if (el != null) roots.Add(el);
		}
		int scanned = 0;
		foreach (var root in roots)
		{
			var buttons = root.FindAll(System.Windows.Automation.TreeScope.Descendants,
				new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ControlTypeProperty, System.Windows.Automation.ControlType.Button));
			foreach (System.Windows.Automation.AutomationElement b in buttons)
			{
				scanned++;
				string name = (b.Current.Name ?? "").ToLowerInvariant();
				string aid = (b.Current.AutomationId ?? "").ToLowerInvariant();
				if (name.Length == 0) continue;
				bool trayLike = aid.Contains("notifyitem") || aid.Contains("systemtray") || b.Current.ClassName.Contains("SystemTray") || b.Current.ClassName == "";
				bool match = (tipKey.Length > 0 && (name.StartsWith(tipKey) || tipKey.StartsWith(name))) || (stem.Length > 2 && name.Contains(stem));
				if (!trayLike || !match) continue;
				if (rightClick)
				{
					try
					{
						var rect = b.Current.BoundingRectangle;
						if (!rect.IsEmpty && rect.Width > 2 && rect.Height > 2)
						{
							SetCursorPos((int)(rect.Left + rect.Width / 2), (int)(rect.Top + rect.Height / 2));
							Thread.Sleep(25);
							mouse_event(0x0008, 0, 0, 0, UIntPtr.Zero);
							Thread.Sleep(25);
							mouse_event(0x0010, 0, 0, 0, UIntPtr.Zero);
							return new Dictionary<string, object> { { "ok", true }, { "how", "uia-rclick" }, { "name", b.Current.Name } };
						}
					}
					catch { }
					continue;
				}
				object pat;
				if (b.TryGetCurrentPattern(System.Windows.Automation.InvokePattern.Pattern, out pat))
				{
					((System.Windows.Automation.InvokePattern)pat).Invoke();
					return new Dictionary<string, object> { { "ok", true }, { "how", "uia" }, { "name", b.Current.Name } };
				}
			}
		}
		return new Dictionary<string, object> { { "ok", false }, { "roots", roots.Count }, { "scanned", scanned } };
	}
}
