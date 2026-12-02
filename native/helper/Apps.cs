using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;

internal static class Apps
{
	public class App
	{
		public string key;

		public string exe;

		public string proc;

		public string name;

		public string icon;

		public uint pid;

		public HashSet<uint> pids = new HashSet<uint>();

		public bool tray;

		public bool pathGuess;

		public List<Dictionary<string, object>> hidden = new List<Dictionary<string, object>>();

		public List<Dictionary<string, object>> windows = new List<Dictionary<string, object>>();
	}

	public static uint ParentPid;

	private static readonly uint MySession;

	private static readonly Dictionary<string, string> IconCache;

	private static readonly Dictionary<string, string> NameCache;

	private static readonly AppRules.PidPathCache PathCache;

	private static HashSet<string> trayPaths;

	private static int trayRegAt;

	private static readonly string WinDir;

	public static readonly HashSet<string> Relaunchable;

	private static readonly string[] RelaunchExtra;

	private static readonly HashSet<string> KnownTray;

	private static readonly Dictionary<long, int> SeenVisible;

	private static readonly HashSet<string> NoiseClass;

	public static readonly Dictionary<string, string> StemHints;

	private static readonly Dictionary<long, int> FgAt;

	private static readonly Dictionary<uint, int> PidFgAt;

	private static readonly HashSet<string> TrayOnly;

	private static Dictionary<uint, N.ProcInfo> snap;

	private static int snapAt;

	public static readonly Dictionary<string, string> LnkIcon;

	public const uint IconPx = 128u;

	public static readonly object IconLock;

	private const string ElectronTrayClass = "Electron_NotifyIconHostWindow";

	private const uint WM_APP1 = 32769u;

	private const uint WM_LBUTTONDOWN = 513u;

	private const uint WM_LBUTTONUP = 514u;

	private const uint QT_NOTIFY = 32869u;

	private const uint NIN_SELECT = 1024u;

	private const uint WM_LBUTTONDBLCLK = 515u;

	private static readonly Dictionary<string, string> GoodHow;

	private static HashSet<string> Noise
	{
		get
		{
			return AppRules.Noise;
		}
	}

	private static bool IsRelaunchable(string stem)
	{
		if (!Relaunchable.Contains(stem))
		{
			return Array.IndexOf(RelaunchExtra, stem) >= 0;
		}
		return true;
	}

	private static void NoteSeen(IntPtr h)
	{
		N.RECT r;
		if (!N.GetWindowRect(h, out r) || r.W < 300 || r.H < 200)
		{
			return;
		}
		lock (SeenVisible)
		{
			if (SeenVisible.Count > 4000)
			{
				SeenVisible.Clear();
			}
			SeenVisible[h.ToInt64()] = Environment.TickCount;
		}
	}

	private static bool WasSeen(IntPtr h)
	{
		lock (SeenVisible)
		{
			return SeenVisible.ContainsKey(h.ToInt64());
		}
	}

	private static bool ChromiumClass(string cls)
	{
		if (!cls.StartsWith("Chrome_WidgetWin_") && !cls.StartsWith("CefBrowserWindow"))
		{
			return cls.StartsWith("Chrome_RenderWidgetHostHWND");
		}
		return true;
	}

	public static bool SafeHidden(IntPtr h)
	{
		if (!IsRestorableHidden(h))
		{
			return false;
		}
		if (N.Cloaked(h) && N.IsWindowVisible(h))
		{
			return true;
		}
		if (!WasSeen(h))
		{
			return false;
		}
		if (ChromiumClass(N.Class(h)))
		{
			return false;
		}
		if (QtClass(N.Class(h)))
		{
			return false;
		}
		return true;
	}

	private static bool QtClass(string cls)
	{
		if (!cls.StartsWith("Qt4") && !cls.StartsWith("Qt5"))
		{
			return cls.StartsWith("Qt6");
		}
		return true;
	}

	public static void AddHint(string path)
	{
		if (string.IsNullOrEmpty(path) || !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
		{
			return;
		}
		lock (StemHints)
		{
			string text = Stem(path);
			if (text.Length > 0 && !StemHints.ContainsKey(text))
			{
				StemHints[text] = path;
			}
		}
	}

	private static string Hint(string stem)
	{
		lock (StemHints)
		{
			string value;
			return StemHints.TryGetValue(stem, out value) ? value : "";
		}
	}

	public static void NoteForeground(IntPtr fg)
	{
		if (fg == IntPtr.Zero)
		{
			return;
		}
		lock (FgAt)
		{
			if (FgAt.Count > 2000)
			{
				FgAt.Clear();
			}
			FgAt[fg.ToInt64()] = Environment.TickCount;
		}
		uint key = N.Pid(fg);
		lock (PidFgAt)
		{
			if (PidFgAt.Count > 2000)
			{
				PidFgAt.Clear();
			}
			PidFgAt[key] = Environment.TickCount;
		}
	}

	private static int PidFgAge(uint pid)
	{
		lock (PidFgAt)
		{
			int value;
			return PidFgAt.TryGetValue(pid, out value) ? (Environment.TickCount - value) : (-1);
		}
	}

	private static int FgAge(IntPtr h)
	{
		lock (FgAt)
		{
			int value;
			return FgAt.TryGetValue(h.ToInt64(), out value) ? (Environment.TickCount - value) : (-1);
		}
	}

	private static string WallpaperExe(string uiPath)
	{
		try
		{
			string text = Path.GetDirectoryName(uiPath) ?? "";
			if (text.IndexOf("wallpaper_engine", StringComparison.OrdinalIgnoreCase) < 0)
			{
				return "";
			}
			string[] array = new string[2] { "wallpaper64.exe", "wallpaper32.exe" };
			foreach (string text2 in array)
			{
				string text3 = Path.Combine(text, text2);
				if (File.Exists(text3) && Process.GetProcessesByName(Path.GetFileNameWithoutExtension(text2)).Length != 0)
				{
					return text3;
				}
			}
		}
		catch
		{
		}
		return "";
	}

	static Apps()
	{
		IconCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
		NameCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
		PathCache = new AppRules.PidPathCache();
		trayPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		trayRegAt = -100000;
		WinDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\') + "\\";
		Relaunchable = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
		{
			"wechat", "weixin", "wxwork", "wegame", "steam", "dingtalk", "feishu", "lark", "telegram", "discord",
			"cloudmusic", "qqmusic", "kugou", "kwmusic", "baidunetdisk", "thunder", "xunlei", "aliyundrive", "wemeetapp", "tencentmeeting",
			"everything", "snipaste", "utools", "clash-verge", "clash for windows", "v2rayn", "epicgameslauncher", "battle.net", "uplay", "upc",
			"origin", "eadesktop", "yy", "douyu", "kook", "oopz", "spotify", "wallpaper32", "wallpaper64"
		};
		RelaunchExtra = new string[4] { "qq", "qqnt", "tim", "wegameapp" };
		KnownTray = new HashSet<string>(Relaunchable.Concat(RelaunchExtra).Concat(new string[1] { "ollama app" }), StringComparer.OrdinalIgnoreCase);
		SeenVisible = new Dictionary<long, int>();
		NoiseClass = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
		{
			"IME", "MSCTFIME UI", "OleMainThreadWndClass", "GDI+ Window", "Chrome_SystemMessageWindow", "CicMarshalWndClass", "tooltips_class32", "SysShadow", "Base_PowerMessageWindow", "DDEMLEvent",
			"DDEMLMom", "WorkerW", "Progman", "NotifyIconOverflowWindow", "Windows.UI.Core.CoreWindow", "ThumbnailDeviceHelperWnd", "TrayNotifyWnd"
		};
		StemHints = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
		FgAt = new Dictionary<long, int>();
		PidFgAt = new Dictionary<uint, int>();
		TrayOnly = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "wallpaper32", "wallpaper64" };
		snap = new Dictionary<uint, N.ProcInfo>();
		snapAt = -100000;
		LnkIcon = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
		IconLock = new object();
		GoodHow = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
		uint session;
		N.ProcessIdToSessionId((uint)Process.GetCurrentProcess().Id, out session);
		MySession = session;
	}

	public static string Stem(string path)
	{
		try
		{
			return Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
		}
		catch
		{
			return "";
		}
	}

	public static string PathOf(uint pid)
	{
		long created = N.ProcStart(pid);
		if (created == 0L)
		{
			return "";
		}
		return PathCache.Get(pid, created, () =>
		{
			long created2;
			string text = N.ProcPathAndStart(pid, out created2);
			return (created2 != created) ? "" : text;
		});
	}

	private static Dictionary<uint, N.ProcInfo> Snap(bool fresh)
	{
		if (fresh || Environment.TickCount - snapAt > 400)
		{
			snap = N.ProcSnapshot();
			snapAt = Environment.TickCount;
		}
		return snap;
	}

	private static string ImageOf(uint pid, Dictionary<uint, N.ProcInfo> ps)
	{
		N.ProcInfo value;
		if (!ps.TryGetValue(pid, out value))
		{
			return "";
		}
		return value.image;
	}

	public static string ExeOfPid(uint pid, Dictionary<uint, N.ProcInfo> ps, out bool guess)
	{
		string text = ImageOf(pid, ps);
		string text2 = AppRules.Resolve(PathOf(pid), text, Hint(AppRules.Stem(text)), out guess);
		N.ProcInfo value;
		if (text2.Length > 0 && ps.TryGetValue(pid, out value) && AppRules.AttributeToParent(Stem(text2), AppRules.Stem(ImageOf(value.ppid, ps))))
		{
			bool guess2;
			string text3 = AppRules.Resolve(PathOf(value.ppid), ImageOf(value.ppid, ps), "", out guess2);
			if (text3.Length > 0)
			{
				text2 = text3;
			}
		}
		return text2;
	}

	public static string ExeOfWindow(IntPtr h)
	{
		uint pid = N.Pid(h);
		Dictionary<uint, N.ProcInfo> ps = Snap(false);
		string path = PathOf(pid);
		pid = RealPid(h, pid, ref path);
		bool guess;
		return ExeOfPid(pid, ps, out guess);
	}

	public static bool WindowBelongsTo(IntPtr h, string exe)
	{
		if (string.IsNullOrEmpty(exe))
		{
			return true;
		}
		if (h == IntPtr.Zero || !N.IsWindow(h))
		{
			return false;
		}
		string text = ExeOfWindow(h);
		return AppRules.OwnerMatches(exe, text, (text.Length > 0) ? "" : ImageOf(N.Pid(h), Snap(false)));
	}

	public static bool IsAltTab(IntPtr h)
	{
		if (!N.IsWindowVisible(h))
		{
			return false;
		}
		N.RECT r;
		if (N.IsIconic(h))
		{
			N.WINDOWPLACEMENT wp = new N.WINDOWPLACEMENT
			{
				length = Marshal.SizeOf(typeof(N.WINDOWPLACEMENT))
			};
			if (!N.GetWindowPlacement(h, ref wp))
			{
				return false;
			}
			r = wp.rcNormal;
		}
		else if (!N.GetWindowRect(h, out r))
		{
			return false;
		}
		return AppRules.IsListable(true, N.Cloaked(h), N.GetWindow(h, 4u) != IntPtr.Zero, N.ExStyle(h), N.GetWindowTextLength(h), N.Class(h), r.W, r.H);
	}

	private static uint RealPid(IntPtr h, uint pid, ref string path)
	{
		if (!path.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase))
		{
			return pid;
		}
		uint found = pid;
		N.EnumChildWindows(h, (IntPtr c, IntPtr l) =>
		{
			uint num = N.Pid(c);
			if (num != pid)
			{
				found = num;
				return false;
			}
			return true;
		}, IntPtr.Zero);
		if (found != pid)
		{
			path = PathOf(found);
		}
		return found;
	}

	public static List<string> TrayPathsSnapshot()
	{
		RefreshTrayRegistry();
		return trayPaths.ToList();
	}

	private static void RefreshTrayRegistry()
	{
		if (Environment.TickCount - trayRegAt < 15000)
		{
			return;
		}
		trayRegAt = Environment.TickCount;
		HashSet<string> hashSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		try
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Control Panel\\NotifyIconSettings"))
			{
				if (registryKey != null)
				{
					string[] subKeyNames = registryKey.GetSubKeyNames();
					foreach (string name in subKeyNames)
					{
						using (RegistryKey registryKey2 = registryKey.OpenSubKey(name))
						{
							string text = ((registryKey2 == null) ? null : (registryKey2.GetValue("ExecutablePath") as string));
							if (!string.IsNullOrEmpty(text))
							{
								hashSet.Add(ExpandKnownFolder(text));
							}
						}
					}
				}
			}
		}
		catch
		{
		}
		try
		{
			using (RegistryKey registryKey3 = Registry.CurrentUser.OpenSubKey("Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\TrayNotify"))
			{
				byte[] array = ((registryKey3 == null) ? null : (registryKey3.GetValue("IconStreams") as byte[]));
				if (array != null && array.Length > 20)
				{
					for (int j = 20; j + 528 <= array.Length && j < 656020; j += 1640)
					{
						StringBuilder stringBuilder = new StringBuilder();
						char c;
						for (int k = 0; k < 264; stringBuilder.Append(c), k++)
						{
							c = (char)(array[j + k * 2] | (array[j + k * 2 + 1] << 8));
							switch (c)
							{
							case 'a':
							case 'b':
							case 'c':
							case 'd':
							case 'e':
							case 'f':
							case 'g':
							case 'h':
							case 'i':
							case 'j':
							case 'k':
							case 'l':
							case 'm':
							case 'n':
							case 'o':
							case 'p':
							case 'q':
							case 'r':
							case 's':
							case 't':
							case 'u':
							case 'v':
							case 'w':
							case 'x':
							case 'y':
							case 'z':
								c = (char)(97 + (c - 97 + 13) % 26);
								continue;
							default:
								if (c >= 'A' && c <= 'Z')
								{
									c = (char)(65 + (c - 65 + 13) % 26);
								}
								continue;
							case '\0':
								break;
							}
							break;
						}
						string text2 = stringBuilder.ToString();
						if (text2.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
						{
							hashSet.Add(ExpandKnownFolder(text2));
						}
					}
				}
			}
		}
		catch
		{
		}
		foreach (string item in hashSet)
		{
			AddHint(item);
		}
		trayPaths = hashSet;
	}

	private static string ExpandKnownFolder(string p)
	{
		if (p.StartsWith("{") && p.Length > 38 && p[37] == '}')
		{
			try
			{
				string text = N.KnownFolder(new Guid(p.Substring(1, 36)));
				if (text != null)
				{
					return text.TrimEnd('\\') + p.Substring(38);
				}
			}
			catch
			{
			}
		}
		return Environment.ExpandEnvironmentVariables(p);
	}

	public static string DisplayName(string exe)
	{
		string value;
		if (NameCache.TryGetValue(exe, out value))
		{
			return value;
		}
		value = "";
		try
		{
			FileVersionInfo versionInfo = FileVersionInfo.GetVersionInfo(exe);
			value = (versionInfo.FileDescription ?? "").Trim();
			if (value.Length == 0 || value.Length > 40)
			{
				value = (versionInfo.ProductName ?? "").Trim();
			}
		}
		catch
		{
		}
		if (value.Length == 0 || value.Length > 40)
		{
			value = Path.GetFileNameWithoutExtension(exe);
		}
		NameCache[exe] = value;
		return value;
	}

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	private static extern uint ExtractIconEx(string file, int idx, IntPtr[] large, IntPtr[] small, uint n);

	public static string ExeIconPng(string file, int idx)
	{
		lock (IconLock)
		{
			return IconX.Png(file, idx, 128);
		}
	}

	private static bool HasIconResource(string exe)
	{
		try
		{
			return ExtractIconEx(exe, -1, null, null, 0u) != 0;
		}
		catch
		{
			return true;
		}
	}

	public static string Icon(string exe, IntPtr hwnd)
	{
		string value;
		if (exe.Length > 0 && IconCache.TryGetValue(exe, out value))
		{
			return value;
		}
		string text = "";
		try
		{
			if (exe.Length > 0 && File.Exists(exe) && HasIconResource(exe))
			{
				text = ExeIconPng(exe, 0);
			}
			if (text.Length == 0 && exe.Length > 0)
			{
				string value2;
				lock (LnkIcon)
				{
					LnkIcon.TryGetValue(exe, out value2);
				}
				if (!string.IsNullOrEmpty(value2))
				{
					int num = value2.LastIndexOf(',');
					int result = 0;
					string text2 = value2;
					if (num > 0 && int.TryParse(value2.Substring(num + 1).Trim(), out result))
					{
						text2 = value2.Substring(0, num);
					}
					text = ExeIconPng(Environment.ExpandEnvironmentVariables(text2.Trim('"')), result);
				}
			}
			if (text.Length == 0 && exe.Length > 0)
			{
				try
				{
					List<string> list = (from f in Directory.GetFiles(Path.GetDirectoryName(exe), "*.ico")
						orderby new FileInfo(f).Length descending
						select f).ToList();
					if (list.Count > 0)
					{
						text = ExeIconPng(list[0], 0);
					}
				}
				catch
				{
				}
			}
			if (text.Length == 0 && hwnd != IntPtr.Zero)
			{
				IntPtr res;
				N.SendMessageTimeout(hwnd, 127u, (IntPtr)1, IntPtr.Zero, 2u, 150u, out res);
				if (res == IntPtr.Zero)
				{
					res = N.GetClassLongPtr(hwnd, -14);
				}
				if (res != IntPtr.Zero)
				{
					text = IconPng(res, false);
				}
			}
			if (text.Length == 0 && exe.Length > 0 && File.Exists(exe))
			{
				using (Icon icon = System.Drawing.Icon.ExtractAssociatedIcon(exe))
				{
					text = IconPng(icon.Handle, false);
				}
			}
		}
		catch
		{
		}
		if (exe.Length > 0)
		{
			IconCache[exe] = text;
		}
		return text;
	}

	private static string IconPng(IntPtr hicon, bool destroy)
	{
		if (hicon == IntPtr.Zero)
		{
			return "";
		}
		try
		{
			using (Icon icon = System.Drawing.Icon.FromHandle(hicon))
			{
				using (Bitmap bitmap = icon.ToBitmap())
				{
					using (MemoryStream memoryStream = new MemoryStream())
					{
						bitmap.Save(memoryStream, ImageFormat.Png);
						return "data:image/png;base64," + Convert.ToBase64String(memoryStream.ToArray());
					}
				}
			}
		}
		catch
		{
			return "";
		}
		finally
		{
			if (destroy)
			{
				N.DestroyIcon(hicon);
			}
		}
	}

	public static List<App> Scan(bool includeTray)
	{
		Dictionary<string, App> byKey = new Dictionary<string, App>(StringComparer.OrdinalIgnoreCase);
		List<App> order = new List<App>();
		Dictionary<uint, N.ProcInfo> ps = Snap(true);
		uint me = (uint)Process.GetCurrentProcess().Id;
		HashSet<uint> topPids = new HashSet<uint>();
		N.EnumWindows((IntPtr h2, IntPtr l) =>
		{
			try
			{
				uint num2 = N.Pid(h2);
				topPids.Add(num2);
				if (!IsAltTab(h2))
				{
					return true;
				}
				if (num2 == ParentPid || num2 == me)
				{
					return true;
				}
				string path = PathOf(num2);
				num2 = RealPid(h2, num2, ref path);
				bool guess2;
				path = ExeOfPid(num2, ps, out guess2);
				string text5 = Stem(path);
				if (TrayOnly.Contains(text5))
				{
					return true;
				}
				if (text5 == "ui32")
				{
					string text6 = WallpaperExe(path);
					if (text6.Length > 0)
					{
						path = text6;
						text5 = Stem(text6);
					}
				}
				if (path.Length == 0 || Noise.Contains(text5))
				{
					return true;
				}
				App value4;
				if (!byKey.TryGetValue(path, out value4))
				{
					value4 = new App
					{
						key = path.ToLowerInvariant(),
						exe = path,
						proc = text5,
						pid = num2,
						name = DisplayName(path),
						pathGuess = guess2
					};
					byKey[path] = value4;
					order.Add(value4);
				}
				value4.pids.Add(num2);
				NoteSeen(h2);
				value4.windows.Add(new Dictionary<string, object>
				{
					{
						"h",
						h2.ToInt64()
					},
					{
						"title",
						N.Text(h2)
					},
					{
						"min",
						N.IsIconic(h2)
					}
				});
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		if (includeTray)
		{
			RefreshTrayRegistry();
			HashSet<string> hashSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
			List<KeyValuePair<uint, string>> list = new List<KeyValuePair<uint, string>>();
			foreach (KeyValuePair<uint, N.ProcInfo> item in ps)
			{
				try
				{
					uint key = item.Key;
					uint session;
					if (key <= 4 || key == ParentPid || key == me || !N.ProcessIdToSessionId(key, out session) || session != MySession)
					{
						continue;
					}
					string text = AppRules.Stem(item.Value.image);
					if (text.Length == 0 || Noise.Contains(text) || (!KnownTray.Contains(text) && trayPaths.Count == 0))
					{
						continue;
					}
					bool guess;
					string text2 = ExeOfPid(key, ps, out guess);
					if (text2.Length != 0)
					{
						if (topPids.Contains(key))
						{
							hashSet.Add(text2);
						}
						list.Add(new KeyValuePair<uint, string>(key, text2 + (guess ? "\0guess" : "")));
					}
				}
				catch
				{
				}
			}
			foreach (KeyValuePair<uint, string> item2 in list)
			{
				try
				{
					uint key2 = item2.Key;
					bool flag = item2.Value.EndsWith("\0guess");
					string text3 = (flag ? item2.Value.Substring(0, item2.Value.Length - 7) : item2.Value);
					App value;
					if (byKey.TryGetValue(text3, out value))
					{
						value.pids.Add(key2);
						continue;
					}
					string text4 = Stem(text3);
					if (AppRules.IsTrayCandidate(KnownTray.Contains(text4), trayPaths.Contains(text3), background: AppRules.IsBackgroundExe(text4, DisplayName(text3)), ownsTopWindow: hashSet.Contains(text3), sameSession: true, underWindows: text3.StartsWith(WinDir, StringComparison.OrdinalIgnoreCase)))
					{
						App app = new App
						{
							key = text3.ToLowerInvariant(),
							exe = text3,
							proc = text4,
							pid = key2,
							name = DisplayName(text3),
							tray = true,
							pathGuess = flag
						};
						app.pids.Add(key2);
						byKey[text3] = app;
						order.Add(app);
					}
				}
				catch
				{
				}
			}
		}
		Dictionary<uint, List<IntPtr>> dictionary = HiddenCandidates();
		Dictionary<uint, IntPtr> hostByPid = new Dictionary<uint, IntPtr>();
		N.EnumWindows((IntPtr intPtr, IntPtr l) =>
		{
			try
			{
				if (N.Class(intPtr) == "Electron_NotifyIconHostWindow")
				{
					hostByPid[N.Pid(intPtr)] = intPtr;
				}
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		foreach (App item3 in order)
		{
			foreach (uint pid2 in item3.pids)
			{
				List<IntPtr> value2;
				if (!dictionary.TryGetValue(pid2, out value2))
				{
					continue;
				}
				foreach (IntPtr h in value2)
				{
					if (!item3.windows.Any((Dictionary<string, object> w) => Convert.ToInt64(w["h"]) == h.ToInt64()))
					{
						uint num = N.Pid(h);
						item3.hidden.Add(new Dictionary<string, object>
						{
							{
								"h",
								h.ToInt64()
							},
							{
								"title",
								N.Text(h)
							},
							{ "pid", num },
							{
								"cloaked",
								N.Cloaked(h)
							},
							{
								"fgAge",
								FgAge(h)
							},
							{
								"mem",
								MemMB(num)
							}
						});
					}
				}
			}
			foreach (uint pid in item3.pids)
			{
				IntPtr value3;
				if (!hostByPid.TryGetValue(pid, out value3))
				{
					continue;
				}
				bool flag2 = false;
				foreach (Dictionary<string, object> window in item3.windows)
				{
					if (N.Pid(new IntPtr(Convert.ToInt64(window["h"]))) == pid)
					{
						flag2 = true;
						break;
					}
				}
				if (!flag2 && !item3.hidden.Any((Dictionary<string, object> x) => Convert.ToUInt32(x["pid"]) == pid))
				{
					item3.hidden.Add(new Dictionary<string, object>
					{
						{
							"h",
							value3.ToInt64()
						},
						{ "title", item3.name },
						{ "pid", pid },
						{ "trayIcon", true },
						{ "cloaked", false },
						{
							"fgAge",
							PidFgAge(pid)
						},
						{
							"mem",
							MemMB(pid)
						}
					});
				}
			}
			foreach (Dictionary<string, object> window2 in item3.windows)
			{
				window2["fgAge"] = FgAge(new IntPtr(Convert.ToInt64(window2["h"])));
			}
			IntPtr hwnd;
			if (item3.windows.Count > 0)
			{
				hwnd = new IntPtr(Convert.ToInt64(item3.windows[0]["h"]));
			}
			else
			{
				hwnd = ((item3.hidden.Count > 0) ? new IntPtr(Convert.ToInt64(item3.hidden[0]["h"])) : IntPtr.Zero);
			}
			item3.icon = Icon(item3.exe, hwnd);
		}
		return order;
	}

	private static string ProcName(uint pid)
	{
		try
		{
			using (Process process = Process.GetProcessById((int)pid))
			{
				return process.ProcessName.ToLowerInvariant();
			}
		}
		catch
		{
			return "";
		}
	}

	private static int MemMB(uint pid)
	{
		try
		{
			using (Process process = Process.GetProcessById((int)pid))
			{
				return (int)(process.WorkingSet64 / 1048576);
			}
		}
		catch
		{
			return 0;
		}
	}

	public static bool IsRestorableHidden(IntPtr h)
	{
		if (N.IsWindowVisible(h) && !N.Cloaked(h))
		{
			return false;
		}
		if (N.GetWindow(h, 4u) != IntPtr.Zero)
		{
			return false;
		}
		long num = N.Style(h);
		long num2 = N.ExStyle(h);
		if ((num & 0x40000000) != 0L)
		{
			return false;
		}
		if ((num2 & 0x80) != 0L && (num2 & 0x40000) == 0L)
		{
			return false;
		}
		if ((num2 & 0x8000000) != 0L)
		{
			return false;
		}
		if (N.GetWindowTextLength(h) == 0)
		{
			return false;
		}
		string text = N.Class(h);
		if (NoiseClass.Contains(text) || (text.StartsWith("HwndWrapper[DefaultDomain") && N.Text(h).Length == 0))
		{
			return false;
		}
		bool flag = text.StartsWith("Chrome_WidgetWin_") || text.StartsWith("Qt5") || text.StartsWith("Qt6") || text.StartsWith("TXGuiFoundation") || text.StartsWith("WeChatMainWnd") || text.StartsWith("Window");
		if ((num & 0xC00000) != 12582912 && (num & 0x40000) == 0L && !flag)
		{
			return false;
		}
		N.WINDOWPLACEMENT wp = new N.WINDOWPLACEMENT
		{
			length = Marshal.SizeOf(typeof(N.WINDOWPLACEMENT))
		};
		N.RECT r;
		if (N.IsIconic(h) && N.GetWindowPlacement(h, ref wp))
		{
			r = wp.rcNormal;
		}
		else
		{
			N.GetWindowRect(h, out r);
		}
		if (r.W < 300 || r.H < 200)
		{
			return false;
		}
		return true;
	}

	private static Dictionary<uint, List<IntPtr>> HiddenCandidates()
	{
		Dictionary<uint, List<IntPtr>> map = new Dictionary<uint, List<IntPtr>>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				if (!SafeHidden(h))
				{
					return true;
				}
				uint key = N.Pid(h);
				List<IntPtr> value;
				if (!map.TryGetValue(key, out value))
				{
					value = (map[key] = new List<IntPtr>());
				}
				value.Add(h);
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return map;
	}

	public static bool ForceForeground(IntPtr h)
	{
		if (!N.IsWindowVisible(h))
		{
			N.ShowWindow(h, 5);
		}
		if (N.IsIconic(h))
		{
			N.ShowWindow(h, 9);
		}
		else
		{
			N.ShowWindow(h, 5);
		}
		if (N.SetForegroundWindow(h) && N.GetForegroundWindow() == h)
		{
			return true;
		}
		IntPtr foregroundWindow = N.GetForegroundWindow();
		uint pid;
		uint num = ((!(foregroundWindow == IntPtr.Zero)) ? N.GetWindowThreadProcessId(foregroundWindow, out pid) : 0u);
		uint currentThreadId = N.GetCurrentThreadId();
		bool flag = num != 0 && num != currentThreadId && N.AttachThreadInput(currentThreadId, num, true);
		try
		{
			N.keybd_event(18, 0, 0u, UIntPtr.Zero);
			N.keybd_event(18, 0, 2u, UIntPtr.Zero);
			N.BringWindowToTop(h);
			N.SetForegroundWindow(h);
		}
		finally
		{
			if (flag)
			{
				N.AttachThreadInput(currentThreadId, num, false);
			}
		}
		if (N.GetForegroundWindow() != h)
		{
			N.SwitchToThisWindow(h, true);
		}
		return N.GetForegroundWindow() == h;
	}

	private static IntPtr HiddenMainWindow(string exe)
	{
		IntPtr best = IntPtr.Zero;
		int bestAge = int.MaxValue;
		long bestArea = 0L;
		Stem(exe);
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				if (!SafeHidden(h))
				{
					return true;
				}
				PathOf(N.Pid(h));
				if (!WindowBelongsTo(h, exe))
				{
					return true;
				}
				int num = FgAge(h);
				if (num < 0)
				{
					num = 2147483646;
				}
				N.RECT r;
				N.GetWindowRect(h, out r);
				long num2 = (long)r.W * (long)r.H;
				if (num < bestAge || (num == bestAge && num2 > bestArea))
				{
					bestAge = num;
					bestArea = num2;
					best = h;
				}
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return best;
	}

	private static bool Launch(string exe)
	{
		try
		{
			if (!File.Exists(exe))
			{
				return false;
			}
			Process.Start(new ProcessStartInfo(exe)
			{
				UseShellExecute = true,
				WorkingDirectory = Path.GetDirectoryName(exe)
			});
			return true;
		}
		catch
		{
			return false;
		}
	}

	public static List<IntPtr> TrayHosts(HashSet<uint> pids)
	{
		List<IntPtr> list = new List<IntPtr>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				if (pids.Contains(N.Pid(h)) && N.Class(h) == "Electron_NotifyIconHostWindow")
				{
					list.Add(h);
				}
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return list;
	}

	public static bool IsTrayHost(IntPtr h)
	{
		try
		{
			return N.IsWindow(h) && N.Class(h) == "Electron_NotifyIconHostWindow";
		}
		catch
		{
			return false;
		}
	}

	private static IntPtr VisibleWindowOf(uint pid)
	{
		IntPtr found = IntPtr.Zero;
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			if (N.Pid(h) == pid && IsAltTab(h))
			{
				found = h;
				return false;
			}
			return true;
		}, IntPtr.Zero);
		return found;
	}

	private static HashSet<long> VisibleNow(HashSet<uint> pids)
	{
		HashSet<long> set = new HashSet<long>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				if (pids.Contains(N.Pid(h)) && IsAltTab(h))
				{
					set.Add(h.ToInt64());
				}
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return set;
	}

	public static Dictionary<string, object> TrayClick(IntPtr host, string exe = null)
	{
		uint num = N.Pid(host);
		if (exe != null && !WindowBelongsTo(host, exe))
		{
			return new Dictionary<string, object>
			{
				{ "ok", false },
				{
					"how",
					"tray-host-not-" + Stem(exe)
				},
				{ "pid", num }
			};
		}
		HashSet<uint> pids = ((exe != null) ? PidsOf(exe) : new HashSet<uint>());
		pids.Add(num);
		HashSet<long> before = VisibleNow(pids);
		try
		{
			N.AllowSetForegroundWindow((int)num);
		}
		catch
		{
		}
		IntPtr intPtr = IntPtr.Zero;
		int num2 = 0;
		for (int i = 2; i <= 9; i++)
		{
			if (!(intPtr == IntPtr.Zero))
			{
				break;
			}
			N.PostMessage(host, 32769u, new IntPtr(i), new IntPtr(513L));
			N.PostMessage(host, 32769u, new IntPtr(i), new IntPtr(514L));
			for (int j = 0; j < 8; j++)
			{
				if (!(intPtr == IntPtr.Zero))
				{
					break;
				}
				Thread.Sleep(60);
				IntPtr f = IntPtr.Zero;
				N.EnumWindows((IntPtr h, IntPtr l) =>
				{
					try
					{
						if (pids.Contains(N.Pid(h)) && IsAltTab(h) && !before.Contains(h.ToInt64()))
						{
							f = h;
							return false;
						}
					}
					catch
					{
					}
					return true;
				}, IntPtr.Zero);
				if (f != IntPtr.Zero && (exe == null || WindowBelongsTo(f, exe)))
				{
					intPtr = f;
				}
			}
			num2 = i;
		}
		if (intPtr != IntPtr.Zero)
		{
			if (N.GetForegroundWindow() != intPtr)
			{
				ForceForeground(intPtr);
			}
			NoteForeground(intPtr);
			NoteSeen(intPtr);
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				intPtr != IntPtr.Zero
			},
			{
				"how",
				"tray-click#" + num2
			},
			{ "pid", num },
			{
				"h",
				intPtr.ToInt64()
			}
		};
	}

	private static bool IsQtTrayHost(IntPtr h)
	{
		try
		{
			string text = N.Class(h);
			return text.EndsWith("TrayIconMessageWindowClass") || (text.StartsWith("Qt") && N.Text(h) == "QTrayIconMessageWindow");
		}
		catch
		{
			return false;
		}
	}

	private static List<IntPtr> QtTrayHosts(HashSet<uint> pids)
	{
		List<IntPtr> list = new List<IntPtr>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				if (pids.Contains(N.Pid(h)) && IsQtTrayHost(h))
				{
					list.Add(h);
				}
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return list;
	}

	private static IntPtr WaitMainShown(HashSet<uint> pids, int ms)
	{
		return WaitMainShown(pids, ms, null, null);
	}

	private static IntPtr WaitMainShown(HashSet<uint> pids, int ms, string exe, HashSet<long> before)
	{
		int num = Environment.TickCount + ms;
		while (Environment.TickCount < num)
		{
			IntPtr w = IntPtr.Zero;
			N.EnumWindows((IntPtr h, IntPtr l) =>
			{
				try
				{
					if (!pids.Contains(N.Pid(h)) || !IsAltTab(h))
					{
						return true;
					}
					if (before != null && before.Contains(h.ToInt64()))
					{
						return true;
					}
					N.RECT r;
					if (!N.GetWindowRect(h, out r) || r.W < 300 || r.H < 200)
					{
						return true;
					}
					if (exe != null && !WindowBelongsTo(h, exe))
					{
						return true;
					}
					w = h;
					return false;
				}
				catch
				{
					return true;
				}
			}, IntPtr.Zero);
			if (w != IntPtr.Zero)
			{
				Thread.Sleep(300);
				if (IsAltTab(w))
				{
					return w;
				}
			}
			Thread.Sleep(70);
		}
		return IntPtr.Zero;
	}

	private static Dictionary<string, object> Shown(IntPtr w, string how, uint pid)
	{
		if (N.GetForegroundWindow() != w)
		{
			ForceForeground(w);
		}
		NoteForeground(w);
		NoteSeen(w);
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "how", how },
			{
				"pid",
				(pid != 0) ? pid : N.Pid(w)
			},
			{
				"h",
				w.ToInt64()
			}
		};
	}

	private static Dictionary<string, object> QtTrayClick(IntPtr host, HashSet<uint> pids, string exeFor)
	{
		uint pid = N.Pid(host);
		try
		{
			N.AllowSetForegroundWindow((int)pid);
		}
		catch
		{
		}
		for (int i = 0; i <= 3; i++)
		{
			N.PostMessage(host, 32869u, IntPtr.Zero, new IntPtr((i << 16) | 0x400));
			IntPtr intPtr = WaitMainShown(pids, (i == 0) ? 900 : 450, exeFor, null);
			if (intPtr != IntPtr.Zero)
			{
				return Shown(intPtr, "qt-tray-click#" + i, pid);
			}
		}
		N.PostMessage(host, 32869u, IntPtr.Zero, new IntPtr(515L));
		IntPtr intPtr2 = WaitMainShown(pids, 700, exeFor, null);
		if (intPtr2 != IntPtr.Zero)
		{
			return Shown(intPtr2, "qt-tray-dblclick", pid);
		}
		return null;
	}

	private static string OwnProtocol(string exe)
	{
		try
		{
			string text = Stem(exe);
			if (text.Length < 2 || text.Contains(" "))
			{
				return "";
			}
			using (RegistryKey registryKey = Registry.ClassesRoot.OpenSubKey(text))
			{
				if (registryKey == null || registryKey.GetValue("URL Protocol") == null)
				{
					return "";
				}
				using (RegistryKey registryKey2 = registryKey.OpenSubKey("shell\\open\\command"))
				{
					if (((registryKey2 == null) ? "" : (Convert.ToString(registryKey2.GetValue("")) ?? "")).IndexOf(exe, StringComparison.OrdinalIgnoreCase) < 0)
					{
						return "";
					}
				}
			}
			return text + ":";
		}
		catch
		{
			return "";
		}
	}

	private static bool OpenUrl(string url)
	{
		try
		{
			Process.Start(new ProcessStartInfo(url)
			{
				UseShellExecute = true
			});
			return true;
		}
		catch
		{
			return false;
		}
	}

	private static HashSet<uint> PidsOf(string exe)
	{
		HashSet<uint> hashSet = new HashSet<uint>();
		Dictionary<uint, N.ProcInfo> dictionary = Snap(true);
		string text = Stem(exe);
		foreach (KeyValuePair<uint, N.ProcInfo> item in dictionary)
		{
			bool guess;
			if (!(AppRules.Stem(item.Value.image) != text) && string.Equals(AppRules.Resolve(PathOf(item.Key), item.Value.image, Hint(text), out guess), exe, StringComparison.OrdinalIgnoreCase))
			{
				hashSet.Add(item.Key);
			}
		}
		return hashSet;
	}

	private static string DiagLine(string stem)
	{
		try
		{
			IEnumerable<string> values = Diag(stem).Take(14).Select((Dictionary<string, object> d) =>
			{
				string[] array = new string[7]
				{
					Convert.ToString(d["cls"]),
					Convert.ToBoolean(d["vis"]) ? "/vis" : "/hid",
					"/",
					null,
					null,
					null,
					null
				};
				object obj2 = d["rect"];
				array[3] = ((obj2 != null) ? obj2.ToString() : null);
				array[4] = "/'";
				array[5] = new string(Convert.ToString(d["title"]).Take(16).ToArray());
				array[6] = "'";
				return string.Concat(array);
			});
			return string.Join(" | ", values);
		}
		catch
		{
			return "";
		}
	}

	public static Dictionary<string, object> OpenTray(string exe, long hwnd)
	{
		string text = Stem(exe);
		string key = AppRules.MethodKey(exe);
		string text2 = "";
		if (hwnd != 0L && !WindowBelongsTo(new IntPtr(hwnd), exe))
		{
			text2 = "hwnd-not-" + text + "→";
			hwnd = 0L;
		}
		if (hwnd != 0L && IsTrayHost(new IntPtr(hwnd)))
		{
			Dictionary<string, object> dictionary = TrayClick(new IntPtr(hwnd), exe);
			if (Convert.ToBoolean(dictionary["ok"]))
			{
				return dictionary;
			}
			text2 = "tray-click-failed→";
		}
		else if (hwnd != 0L && N.IsWindow(new IntPtr(hwnd)))
		{
			IntPtr intPtr = new IntPtr(hwnd);
			if ((N.IsWindowVisible(intPtr) && !N.Cloaked(intPtr)) || SafeHidden(intPtr))
			{
				bool flag = ForceForeground(intPtr) || N.IsWindowVisible(intPtr);
				if (flag)
				{
					NoteForeground(intPtr);
				}
				return new Dictionary<string, object>
				{
					{ "ok", flag },
					{ "how", "show-hwnd" },
					{ "h", hwnd }
				};
			}
			text2 = "hwnd-unsafe→";
		}
		HashSet<uint> hashSet = PidsOf(exe);
		bool flag2 = AppRules.IsBackgroundExe(text, DisplayName(exe));
		string value;
		lock (GoodHow)
		{
			GoodHow.TryGetValue(key, out value);
		}
		List<string> list = new List<string> { "electron", "qt", "url", "relaunch", "hidden" };
		if (!IsRelaunchable(text))
		{
			list.Remove("relaunch");
			list.Add("relaunch");
		}
		if (flag2)
		{
			list.Remove("relaunch");
		}
		if (value != null && list.Remove(value))
		{
			list.Insert(0, value);
		}
		bool flag3 = false;
		foreach (string item in list)
		{
			Dictionary<string, object> dictionary2 = null;
			switch (item)
			{
			case "electron":
			{
				List<IntPtr> list2 = TrayHosts(hashSet);
				if (list2.Count == 0)
				{
					continue;
				}
				IntPtr host = list2[0];
				int num = int.MaxValue;
				foreach (IntPtr item2 in list2)
				{
					int num2 = PidFgAge(N.Pid(item2));
					if (num2 >= 0 && num2 < num)
					{
						num = num2;
						host = item2;
					}
				}
				dictionary2 = TrayClick(host, exe);
				if (!Convert.ToBoolean(dictionary2["ok"]))
				{
					dictionary2 = null;
					text2 += "tray-click-failed→";
				}
				break;
			}
			case "qt":
			{
				List<IntPtr> list3 = QtTrayHosts(hashSet);
				if (list3.Count == 0)
				{
					continue;
				}
				foreach (IntPtr item3 in list3)
				{
					dictionary2 = QtTrayClick(item3, hashSet, exe);
					if (dictionary2 != null)
					{
						break;
					}
				}
				if (dictionary2 == null)
				{
					text2 += "qt-tray-click-failed→";
				}
				break;
			}
			case "url":
			{
				string text3 = OwnProtocol(exe);
				if (text3.Length == 0 || hashSet.Count == 0)
				{
					continue;
				}
				if (!OpenUrl(text3))
				{
					text2 += "url-failed→";
					continue;
				}
				IntPtr intPtr4 = WaitMainShown(hashSet, 2600, exe, null);
				if (intPtr4 != IntPtr.Zero)
				{
					dictionary2 = Shown(intPtr4, "url:" + text3, 0u);
				}
				else
				{
					text2 = text2 + "url(" + text3 + ")-no-window→";
				}
				break;
			}
			case "relaunch":
			{
				if (flag3 || !File.Exists(exe))
				{
					continue;
				}
				HashSet<long> before = VisibleNow(hashSet);
				flag3 = Launch(exe);
				if (!flag3)
				{
					text2 += "relaunch-failed→";
					continue;
				}
				IntPtr intPtr3;
				if (hashSet.Count > 0)
				{
					intPtr3 = WaitMainShown(hashSet, 2600, exe, before);
				}
				else
				{
					Thread.Sleep(400);
					intPtr3 = WaitMainShown(PidsOf(exe), 3600, exe, null);
				}
				if (AppRules.LaunchVerified(flag3, intPtr3 != IntPtr.Zero))
				{
					dictionary2 = Shown(intPtr3, (hashSet.Count > 0) ? "relaunch" : "launch", 0u);
				}
				else
				{
					text2 = text2 + ((hashSet.Count > 0) ? "relaunch" : "launch") + "-no-window→";
				}
				break;
			}
			case "hidden":
			{
				IntPtr intPtr2 = HiddenMainWindow(exe);
				if (intPtr2 == IntPtr.Zero)
				{
					continue;
				}
				if (ForceForeground(intPtr2) || N.IsWindowVisible(intPtr2))
				{
					NoteForeground(intPtr2);
					dictionary2 = new Dictionary<string, object>
					{
						{ "ok", true },
						{ "how", "show-hidden" },
						{
							"h",
							intPtr2.ToInt64()
						}
					};
				}
				else
				{
					text2 += "show-hidden-failed→";
				}
				break;
			}
			}
			if (dictionary2 != null)
			{
				lock (GoodHow)
				{
					GoodHow[key] = item;
				}
				dictionary2["how"] = text2 + Convert.ToString(dictionary2["how"]);
				dictionary2["verified"] = true;
				return dictionary2;
			}
		}
		lock (GoodHow)
		{
			GoodHow.Remove(key);
		}
		Console.Error.WriteLine("[tray] " + text + ": nothing brought a window up (" + text2 + ")" + (flag2 ? " [background exe, not launched]" : "") + " windows: " + DiagLine(text));
		return new Dictionary<string, object>
		{
			{ "ok", false },
			{
				"how",
				(text2.Length > 0) ? (text2 + "none") : "none"
			},
			{ "verified", false },
			{ "background", flag2 }
		};
	}

	public static long[] OwnedOnly(long[] hwnds, string exe, out int dropped)
	{
		dropped = 0;
		if (string.IsNullOrEmpty(exe))
		{
			return hwnds;
		}
		List<long> list = new List<long>();
		foreach (long num in hwnds)
		{
			if (WindowBelongsTo(new IntPtr(num), exe))
			{
				list.Add(num);
			}
			else
			{
				dropped++;
			}
		}
		if (dropped > 0)
		{
			Console.Error.WriteLine("[win] dropped " + dropped + " hwnd(s) not owned by " + Stem(exe));
		}
		return list.ToArray();
	}

	public static Dictionary<string, object> Toggle(long[] hwnds, IntPtr lastFg, bool forceShow)
	{
		List<IntPtr> list = hwnds.Select((long x) => new IntPtr(x)).Where(N.IsWindow).ToList();
		if (list.Count == 0)
		{
			return new Dictionary<string, object> { { "ok", false } };
		}
		if (!forceShow && list.Contains(lastFg) && !N.IsIconic(lastFg))
		{
			foreach (IntPtr item in list)
			{
				N.ShowWindowAsync(item, 6);
			}
			return new Dictionary<string, object>
			{
				{ "ok", true },
				{ "action", "minimize" }
			};
		}
		bool flag = ForceForeground(list[0]);
		return new Dictionary<string, object>
		{
			{ "ok", flag },
			{ "action", "activate" }
		};
	}

	public static Dictionary<string, object> Close(long[] hwnds)
	{
		for (int i = 0; i < hwnds.Length; i++)
		{
			N.PostMessage(new IntPtr(hwnds[i]), 16u, IntPtr.Zero, IntPtr.Zero);
		}
		return new Dictionary<string, object> { { "ok", true } };
	}

	public static Dictionary<string, object> Rects(long[] hwnds, IntPtr lastFg)
	{
		List<object> list = new List<object>();
		bool flag = false;
		foreach (long num in hwnds)
		{
			IntPtr intPtr = new IntPtr(num);
			if (!N.IsWindow(intPtr))
			{
				continue;
			}
			bool flag2 = N.IsIconic(intPtr);
			N.RECT r2;
			if (flag2)
			{
				N.WINDOWPLACEMENT wp = new N.WINDOWPLACEMENT
				{
					length = Marshal.SizeOf(typeof(N.WINDOWPLACEMENT))
				};
				if (!N.GetWindowPlacement(intPtr, ref wp))
				{
					continue;
				}
				N.MONITORINFO mi = new N.MONITORINFO
				{
					cbSize = Marshal.SizeOf(typeof(N.MONITORINFO))
				};
				IntPtr m = N.MonitorFromRect(ref wp.rcNormal, 2u);
				N.RECT r;
				bool flag3 = WinSnap.Cached(intPtr, out r);
				if (N.GetMonitorInfo(m, ref mi))
				{
					int[] array = FxGeom.RestoreRect(new int[4]
					{
						wp.rcNormal.L,
						wp.rcNormal.T,
						wp.rcNormal.R,
						wp.rcNormal.B
					}, (wp.flags & 2) != 0, new int[4]
					{
						mi.rcWork.L,
						mi.rcWork.T,
						mi.rcWork.R,
						mi.rcWork.B
					}, new int[4]
					{
						mi.rcMonitor.L,
						mi.rcMonitor.T,
						mi.rcMonitor.R,
						mi.rcMonitor.B
					}, (!flag3) ? null : new int[4] { r.L, r.T, r.R, r.B }, ResizeBorder(intPtr));
					r2 = new N.RECT
					{
						L = array[0],
						T = array[1],
						R = array[2],
						B = array[3]
					};
				}
				else
				{
					r2 = (flag3 ? r : wp.rcNormal);
				}
			}
			else if (N.DwmGetWindowAttribute(intPtr, 9, out r2, Marshal.SizeOf(typeof(N.RECT))) != 0)
			{
				N.GetWindowRect(intPtr, out r2);
			}
			else
			{
				WinSnap.NoteRect(intPtr);
			}
			if (intPtr == lastFg && !flag2)
			{
				flag = true;
			}
			list.Add(new Dictionary<string, object>
			{
				{ "h", num },
				{ "x", r2.L },
				{ "y", r2.T },
				{ "w", r2.W },
				{ "hgt", r2.H },
				{ "iconic", flag2 }
			});
		}
		return new Dictionary<string, object>
		{
			{ "fg", flag },
			{ "rects", list }
		};
	}

	[DllImport("user32.dll")]
	private static extern uint GetDpiForWindow(IntPtr h);

	[DllImport("user32.dll")]
	private static extern int GetSystemMetricsForDpi(int i, uint dpi);

	private static int ResizeBorder(IntPtr h)
	{
		try
		{
			if ((N.Style(h) & 0x40000) == 0L)
			{
				return 0;
			}
			uint num = GetDpiForWindow(h);
			if (num == 0)
			{
				num = 96u;
			}
			return GetSystemMetricsForDpi(32, num) + GetSystemMetricsForDpi(92, num);
		}
		catch
		{
			return 0;
		}
	}

	public static List<Dictionary<string, object>> Diag(string stem)
	{
		List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				uint num = N.Pid(h);
				if (!string.Equals(ProcName(num), stem, StringComparison.OrdinalIgnoreCase))
				{
					return true;
				}
				N.RECT r;
				N.GetWindowRect(h, out r);
				list.Add(new Dictionary<string, object>
				{
					{
						"h",
						h.ToInt64()
					},
					{ "pid", num },
					{
						"cls",
						N.Class(h)
					},
					{
						"title",
						N.Text(h)
					},
					{
						"vis",
						N.IsWindowVisible(h)
					},
					{
						"cloak",
						N.Cloaked(h)
					},
					{
						"owner",
						N.GetWindow(h, 4u).ToInt64()
					},
					{
						"st",
						N.Style(h).ToString("X")
					},
					{
						"ex",
						N.ExStyle(h).ToString("X")
					},
					{
						"rect",
						r.L + "," + r.T + "," + r.W + "x" + r.H
					},
					{
						"iconic",
						N.IsIconic(h)
					},
					{
						"fgAge",
						FgAge(h)
					},
					{
						"restorable",
						IsRestorableHidden(h)
					},
					{
						"seen",
						WasSeen(h)
					},
					{
						"safe",
						SafeHidden(h)
					}
				});
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		return list;
	}
}
