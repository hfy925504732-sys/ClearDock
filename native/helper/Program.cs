using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class Program
{
	private static readonly object OutLock = new object();

	private static readonly JavaScriptSerializer J = new JavaScriptSerializer
	{
		MaxJsonLength = int.MaxValue
	};

	private static volatile bool watchApps = true;

	private static volatile bool watchFs = true;

	private static volatile bool watchVol = true;

	private static volatile bool meter = false;

	private static volatile bool includeTray = true;

	private static IntPtr lastFg = IntPtr.Zero;

	private static volatile int fastUntil = 0;

	private static string lastAppsSig = "";

	private static string lastFsSig = "";

	private static string lastVolSig = "";

	private static string lastFoldersSig = "";

	private static List<Dictionary<string, object>> lastFolderList;

	private static readonly Dictionary<long, int> selfMin = new Dictionary<long, int>();

	private static long glassSeq;

	public static void Send(object o)
	{
		string value;
		try
		{
			value = J.Serialize(o);
		}
		catch
		{
			return;
		}
		lock (OutLock)
		{
			Console.Out.Write(value);
			Console.Out.Write('\n');
			Console.Out.Flush();
		}
	}

	private static object Arg(Dictionary<string, object> m, string k)
	{
		object value;
		if (!m.TryGetValue(k, out value))
		{
			return null;
		}
		return value;
	}

	private static long[] Longs(object v)
	{
		ArrayList arrayList = v as ArrayList;
		if (arrayList != null)
		{
			return (from object x in arrayList
				select Convert.ToInt64(x)).ToArray();
		}
		object[] array = v as object[];
		if (array != null)
		{
			return array.Select((object x) => Convert.ToInt64(x)).ToArray();
		}
		if (v != null)
		{
			return new long[1] { Convert.ToInt64(v) };
		}
		return new long[0];
	}

	private static object Dispatch(string c, Dictionary<string, object> m)
	{
		switch (c)
		{
		case "ping":
			return "pong";
		case "winkey.set":
			return WinKey.Set(Convert.ToBoolean(Arg(m, "on") ?? ((object)true)));
		case "ctrl2.set":
			return WinKey.SetCtrl2(Convert.ToBoolean(Arg(m, "on") ?? ((object)true)));
		case "winkey.status":
			return new Dictionary<string, object>
			{
				{
					"status",
					WinKey.Status
				},
				{
					"taps",
					WinKey.Taps
				}
			};
		case "vol.get":
			return Audio.State();
		case "vol.set":
			return Audio.Set(Convert.ToInt32(Arg(m, "v")));
		case "vol.mute":
			return Audio.Mute(Arg(m, "v"));
		case "vol.devices":
			return Audio.Devices();
		case "diag":
			return Diag();
		case "audio.probe":
			return AudioProbe.Run();
		case "win.diag":
			return Apps.Diag(Convert.ToString(Arg(m, "stem")));
		case "vol.setdef":
			return Audio.SetDefault(Convert.ToString(Arg(m, "v")));
		case "meter":
			meter = Convert.ToBoolean(Arg(m, "v"));
			return meter;
		case "watch":
			if (Arg(m, "apps") != null)
			{
				watchApps = Convert.ToBoolean(Arg(m, "apps"));
			}
			if (Arg(m, "fs") != null)
			{
				watchFs = Convert.ToBoolean(Arg(m, "fs"));
			}
			if (Arg(m, "tray") != null)
			{
				includeTray = Convert.ToBoolean(Arg(m, "tray"));
			}
			lastAppsSig = "";
			return true;
		case "apps.scan":
			return AppsPayload(Apps.Scan(includeTray));
		case "win.toggle":
		{
			int dropped;
			Dictionary<string, object> dictionary = Apps.Toggle(Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped), lastFg, Convert.ToBoolean(Arg(m, "show") ?? ((object)false)));
			if (dropped > 0)
			{
				dictionary["dropped"] = dropped;
			}
			return dictionary;
		}
		case "win.activate":
		{
			int dropped5;
			Dictionary<string, object> dictionary3 = Apps.Toggle(Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped5), lastFg, true);
			if (dropped5 > 0)
			{
				dictionary3["dropped"] = dropped5;
			}
			return dictionary3;
		}
		case "win.rect":
		{
			int dropped6;
			return Apps.Rects(Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped6), lastFg);
		}
		case "win.close":
		{
			int dropped4;
			return Apps.Close(Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped4));
		}
		case "win.show":
		{
			int dropped3;
			return AiOps.Show(Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped3), Convert.ToString(Arg(m, "cmd")));
		}
		case "recycle.info":
			return AiOps.RecycleInfo();
		case "recycle.empty":
			return AiOps.RecycleEmpty();
		case "brightness":
			return AiOps.Brightness(Arg(m, "v"));
		case "folders.list":
			return Folders.List();
		case "folders.live":
			return LiveThumb.Show(Convert.ToInt64(Arg(m, "h") ?? ((object)0)), Convert.ToInt32(Arg(m, "x") ?? ((object)0)), Convert.ToInt32(Arg(m, "y") ?? ((object)0)), Convert.ToInt32(Arg(m, "w") ?? ((object)0)), Convert.ToInt32(Arg(m, "hh") ?? ((object)0)), Convert.ToInt32(Arg(m, "r") ?? ((object)0)));
		case "folders.liveoff":
			return LiveThumb.Hide(Convert.ToString(Arg(m, "why") ?? "off"));
		case "alttab.set":
			return AltTab.Set(Convert.ToBoolean(Arg(m, "on") ?? ((object)false)));
		case "alttab.ack":
			AltTab.Ack(Convert.ToInt32(Arg(m, "seq") ?? ((object)0)));
			return new Dictionary<string, object> { { "ok", true } };
		case "alttab.sel":
			AltTab.Sel(Convert.ToInt32(Arg(m, "seq") ?? ((object)0)), Convert.ToInt32(Arg(m, "sel") ?? ((object)(-1))));
			return new Dictionary<string, object> { { "ok", true } };
		case "alttab.pick":
			return AltTab.Pick(Convert.ToInt32(Arg(m, "seq") ?? ((object)0)), Convert.ToInt64(Arg(m, "h") ?? ((object)0)), Convert.ToString(Arg(m, "exe")));
		case "alttab.stats":
			return AltTab.Stats();
		case "alttab.peek":
			return AltTab.Peek();
		case "launch.arm":
			return LaunchHold.Arm(Convert.ToString(Arg(m, "stem") ?? ""), Convert.ToString(Arg(m, "cls") ?? ""), Convert.ToInt32(Arg(m, "ms") ?? ((object)4000)));
		case "launch.reveal":
			return LaunchHold.Reveal(Convert.ToInt64(Arg(m, "h") ?? ((object)0)), Convert.ToString(Arg(m, "why") ?? "dock"));
		case "launch.stats":
			return LaunchHold.Stats();
		case "attn.start":
			return Attention.Start();
		case "attn.stats":
			return Attention.Stats();
		case "toast.start":
			return Toasts.Start();
		case "toast.stop":
			return Toasts.Stop();
		case "toast.status":
			return Toasts.Status();
		case "live.ping":
			return LiveThumb.Ping(Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "live.size":
			return LiveThumb.Size(Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "alttab.live":
			return LiveThumb.Show(Convert.ToInt64(Arg(m, "h") ?? ((object)0)), Convert.ToInt32(Arg(m, "x") ?? ((object)0)), Convert.ToInt32(Arg(m, "y") ?? ((object)0)), Convert.ToInt32(Arg(m, "w") ?? ((object)0)), Convert.ToInt32(Arg(m, "hh") ?? ((object)0)), Convert.ToInt32(Arg(m, "r") ?? ((object)0)), "alttab");
		case "win.snap":
			return WinSnap.SnapNow(new IntPtr(Convert.ToInt64(Arg(m, "h") ?? ((object)0))));
		case "snap.on":
			WinSnap.On = Convert.ToBoolean(Arg(m, "on") ?? ((object)true));
			return WinSnap.On;
		case "folders.snap":
			return Folders.Snap(Longs(Arg(m, "h")), Convert.ToInt32(Arg(m, "w") ?? ((object)520)));
		case "win.minimize":
		{
			int dropped2;
			long[] array = Apps.OwnedOnly(Longs(Arg(m, "h")), Convert.ToString(Arg(m, "exe")), out dropped2);
			foreach (long num2 in array)
			{
				lock (selfMin)
				{
					selfMin[num2] = Environment.TickCount;
				}
				N.ShowWindowAsync(new IntPtr(num2), 6);
			}
			return true;
		}
		case "desk.icons":
			return DeskIcons.Run(Convert.ToString(Arg(m, "action")));
		case "tray.open":
			return Apps.OpenTray(Convert.ToString(Arg(m, "exe")), Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "apps.hints":
		{
			ArrayList arrayList2 = Arg(m, "paths") as ArrayList;
			if (arrayList2 != null)
			{
				foreach (object item in arrayList2)
				{
					Apps.AddHint(Convert.ToString(item));
				}
			}
			return true;
		}
		case "startapps":
		{
			object scanned = StartApps.Scan(Convert.ToString(Arg(m, "dir")));
			NativeOps.MaybeTrimMemory(true);
			return scanned;
		}
		case "icon.file":
			return Apps.ExeIconPng(Convert.ToString(Arg(m, "path")), Convert.ToInt32(Arg(m, "idx") ?? ((object)0)));
		case "proc.kill":
		{
			string text3 = Convert.ToString(Arg(m, "exe"));
			int num = 0;
			Process[] processesByName = Process.GetProcessesByName(Apps.Stem(text3));
			foreach (Process process2 in processesByName)
			{
				try
				{
					if (string.Equals(Apps.PathOf((uint)process2.Id), text3, StringComparison.OrdinalIgnoreCase))
					{
						process2.CloseMainWindow();
						num++;
					}
				}
				catch
				{
				}
			}
			return num;
		}
		case "win.affinity":
		{
			Dictionary<string, object> dictionary2 = new Dictionary<string, object>();
			long[] array = Longs(Arg(m, "h"));
			for (int i = 0; i < array.Length; i++)
			{
				long value = array[i];
				uint affinity;
				bool windowDisplayAffinity = N.GetWindowDisplayAffinity(new IntPtr(value), out affinity);
				dictionary2[value.ToString()] = (windowDisplayAffinity ? ((object)(long)affinity) : ((object)(-1L)));
			}
			return dictionary2;
		}
		case "anim.get":
			return Anim.State();
		case "anim.set":
			return Anim.Set(Arg(m, "min"), Arg(m, "restoreTo"));
		case "glass.set":
			return Glass.Set(Arg(m, "items"), Arg(m, "above"), Convert.ToInt64(Arg(m, "_seq") ?? ((object)(-1))));
		case "glass.probe":
			return Glass.Probe(Arg(m, "pts"));
		case "glass.caps":
			return Glass.Caps();
		case "glass.hide":
			return Glass.HideAll();
		case "glass.fx":
			return Glass.Fx(m);
		case "glass.dstatus":
			return Glass.DStatus();
		case "glass.dhost":
		{
			string text2 = Convert.ToString(Arg(m, "op"));
			switch (text2)
			{
			case "start":
				return DwmGlass.StartHost();
			case "stop":
				return DwmGlass.StopHost();
			case "install":
				return DwmGlass.InstallTask();
			default:
				return DwmGlass.HostState(text2 == "fresh");
			}
		}
		case "wall.info":
			return Anim.Wallpaper();
		case "proc.path":
		{
			ArrayList arrayList = Arg(m, "names") as ArrayList;
			if (arrayList != null)
			{
				foreach (object item2 in arrayList)
				{
					Process[] processesByName = Process.GetProcessesByName(Convert.ToString(item2));
					foreach (Process process in processesByName)
					{
						try
						{
							string text = Apps.PathOf((uint)process.Id);
							if (!string.IsNullOrEmpty(text))
							{
								return text;
							}
						}
						catch
						{
						}
					}
				}
			}
			return "";
		}
		case "apps.fast":
			fastUntil = Environment.TickCount + Math.Min(15000, Convert.ToInt32(Arg(m, "ms") ?? ((object)8000)));
			return true;
		case "fs.get":
			return ShellOps.Fullscreen(N.GetForegroundWindow());
		case "fs.exclude":
			return ShellOps.SetFsExclude(Arg(m, "list"));
		case "cursor.state":
			return ShellOps.CursorState();
		case "taskbar.hide":
			return ShellOps.Hide();
		case "taskbar.show":
			return ShellOps.Show();
		case "taskbar.state":
			return ShellOps.State();
		case "taskbar.legacy":
			return ShellOps.LegacyRestore(Convert.ToInt32(Arg(m, "si") ?? ((object)(-1))));
		case "media.key":
		{
			byte vk = Convert.ToByte(Arg(m, "vk"));
			N.keybd_event(vk, 0, 1u, UIntPtr.Zero);
			N.keybd_event(vk, 0, 3u, UIntPtr.Zero);
			return true;
		}
		case "stats":
			return ShellOps.Stats();
		case "batt":
			return ShellOps.Battery();
		case "net":
			return ShellOps.Net();
		case "native.icon":
			return NativeOps.GetIconPng(Convert.ToString(Arg(m, "path") ?? ""));
		case "native.keyboard":
			return NativeOps.GetKeyboardStatus();
		case "native.keyboardNext":
			return NativeOps.SwitchKeyboardLayout();
		case "native.disks":
			return NativeOps.GetDisks();
		case "native.luma":
			return NativeOps.SampleLuma(Convert.ToString(Arg(m, "spec") ?? ""));
		case "native.wallpaperColors":
			return NativeOps.SampleWallpaperColors();
		case "native.wallpaperFrame":
			return NativeOps.CaptureWallpaperFrame(
				Convert.ToInt32(Arg(m, "w") ?? 448), Convert.ToInt32(Arg(m, "h") ?? 252),
				Convert.ToBoolean(Arg(m, "rgb") ?? ((object)true)),
				Convert.ToDouble(Arg(m, "fx") ?? 0.0), Convert.ToDouble(Arg(m, "fy") ?? 0.0),
				Convert.ToDouble(Arg(m, "fw") ?? 0.0), Convert.ToDouble(Arg(m, "fh") ?? 0.0),
				Convert.ToInt64(Arg(m, "dh") ?? ((object)0)));
		case "native.wallpaperCrop":
			return NativeOps.CropWallpaperRegion(
				Convert.ToDouble(Arg(m, "rx") ?? 0.0), Convert.ToDouble(Arg(m, "ry") ?? 0.0),
				Convert.ToDouble(Arg(m, "rw") ?? 0.0), Convert.ToDouble(Arg(m, "rh") ?? 0.0),
				Convert.ToInt32(Arg(m, "w") ?? 320), Convert.ToInt32(Arg(m, "h") ?? 180));
		case "native.fonts":
			return NativeOps.ListSystemFonts();
		case "native.lbtn":
			return NativeOps.IsLeftButtonDown();
		case "native.depthMask":
			return NativeOps.SampleDepthMask(
				Convert.ToDouble(Arg(m, "rx") ?? 0.0), Convert.ToDouble(Arg(m, "ry") ?? 0.0),
				Convert.ToDouble(Arg(m, "rw") ?? 0.0), Convert.ToDouble(Arg(m, "rh") ?? 0.0));
		case "native.snap":
			return NativeOps.SnapForeground(Convert.ToString(Arg(m, "mode") ?? ""), Apps.ParentPid);
		case "native.desktopPin":
			return NativeOps.DesktopPin(Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "native.desktopSink":
			return NativeOps.DesktopSink(Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "native.dockStyle":
			return NativeOps.DockStyle(Convert.ToInt64(Arg(m, "h") ?? ((object)0)), Convert.ToBoolean(Arg(m, "noActivate") ?? ((object)false)));
		case "live.dismiss":
			return LiveWatch.Dismiss(Convert.ToUInt32(Arg(m, "nid") ?? ((object)0)));
		case "live.mic":
			return LiveWatch.MicCmd(Convert.ToString(Arg(m, "op") ?? "toggle"));
		case "live.tray":
			return LiveWatch.TrayList();
		case "live.trayInvoke":
			return LiveWatch.TrayInvoke(Convert.ToString(Arg(m, "exe") ?? ""), Convert.ToString(Arg(m, "tip") ?? ""), Convert.ToBoolean(Arg(m, "right") ?? ((object)false)));
		case "live.suppressToast":
			return LiveWatch.SetSuppressToast(Convert.ToBoolean(Arg(m, "on") ?? ((object)false)));
		case "smtc.ignore":
		{
			var arr = Arg(m, "list") as ArrayList;
			var list = arr != null ? (from object x in arr select Convert.ToString(x)).ToArray() : new string[0];
			return SmtcWatch.SetIgnore(list);
		}
		case "smtc.cmd":
			return SmtcWatch.Cmd(Convert.ToString(Arg(m, "op") ?? ""), Convert.ToDouble(Arg(m, "ms") ?? ((object)0.0)));
		case "search.query":
			return ExtraOps.SearchQuery(Convert.ToString(Arg(m, "q") ?? ""), Convert.ToInt32(Arg(m, "limit") ?? ((object)24)));
		case "dl.info":
			return ExtraOps.DownloadInfo(Convert.ToString(Arg(m, "path") ?? ""));
		case "file.openwith":
			return ExtraOps.FileOpenWith(Convert.ToString(Arg(m, "path") ?? ""));
		case "hw.status":
			return ExtraOps.HardwareStatus();
		case "hw.wifi":
			return ExtraOps.SetRadio(Windows.Devices.Radios.RadioKind.WiFi, Arg(m, "on"));
		case "hw.bt":
			return ExtraOps.SetRadio(Windows.Devices.Radios.RadioKind.Bluetooth, Arg(m, "on"));
		case "catalog.scan":
			return ExtraOps.CatalogScan();
		case "win.exactRect":
			return ExtraOps.ExactRect(Convert.ToInt64(Arg(m, "h") ?? ((object)0)));
		case "clip.writeImage":
			return ClipboardWatch.WriteImage(Convert.ToString(Arg(m, "path") ?? ""));
		default:
			return new Dictionary<string, object> { 
			{
				"error",
				"unknown command " + c
			} };
		}
	}

	private static object Diag()
	{
		List<Apps.App> source = Apps.Scan(includeTray);
		return new Dictionary<string, object>
		{
			{
				"version",
				typeof(Program).Assembly.GetName().Version.ToString()
			},
			{
				"exe",
				Assembly.GetExecutingAssembly().Location
			},
			{
				"os",
				Environment.OSVersion.VersionString
			},
			{
				"x64",
				Environment.Is64BitProcess
			},
			{
				"audio",
				Audio.Diag()
			},
			{
				"anim",
				Anim.State()
			},
			{
				"taskbarHidden",
				ShellOps.Hidden
			},
			{
				"apps",
				source.Select((Apps.App a) => new Dictionary<string, object>
				{
					{ "proc", a.proc },
					{ "exe", a.exe },
					{ "tray", a.tray },
					{ "guess", a.pathGuess },
					{
						"windows",
						a.windows.Count
					},
					{
						"hidden",
						a.hidden.Select((Dictionary<string, object> h) =>
						{
							object obj = h["title"];
							string obj2 = ((obj != null) ? obj.ToString() : null);
							object obj3 = h["h"];
							return obj2 + "#" + ((obj3 != null) ? obj3.ToString() : null) + (Convert.ToBoolean(h["cloaked"]) ? "(cloaked)" : "");
						}).ToList()
					},
					{
						"icon",
						(a.icon != null) ? a.icon.Length : 0
					}
				}).ToList()
			},
			{
				"trayRegistry",
				Apps.TrayPathsSnapshot()
			},
			{
				"hints",
				Apps.StemHints.Count
			}
		};
	}

	private static object AppsPayload(List<Apps.App> apps)
	{
		return apps.Select((Apps.App a) => new Dictionary<string, object>
		{
			{ "key", a.key },
			{ "exe", a.exe },
			{ "proc", a.proc },
			{ "name", a.name },
			{ "pid", a.pid },
			{
				"pids",
				a.pids.ToList()
			},
			{ "tray", a.tray },
			{ "icon", a.icon },
			{ "windows", a.windows },
			{ "hidden", a.hidden },
			{ "pathGuess", a.pathGuess }
		}).ToList();
	}

	private static void Monitor()
	{
		int num = 0;
		while (true)
		{
			try
			{
				IntPtr foregroundWindow = N.GetForegroundWindow();
				if (foregroundWindow != IntPtr.Zero && N.Pid(foregroundWindow) != Apps.ParentPid)
				{
					string text = N.Class(foregroundWindow);
					if (text != "Shell_TrayWnd" && text != "Progman" && text != "WorkerW")
					{
						lastFg = foregroundWindow;
						Apps.NoteForeground(foregroundWindow);
					}
				}
				if (watchFs)
				{
					Dictionary<string, object> dictionary = ShellOps.Fullscreen(foregroundWindow);
					if (!dictionary.ContainsKey("self"))
					{
						string text2 = ((Convert.ToBoolean(dictionary["fs"]) && (!dictionary.ContainsKey("primary") || !object.Equals(dictionary["primary"], false))) ? "1" : "0");
						if (text2 != lastFsSig)
						{
							lastFsSig = text2;
							ShellOps.FsActive = text2 == "1";
							Send(new Dictionary<string, object>
							{
								{ "ev", "fs" },
								{ "d", dictionary }
							});
						}
					}
				}
				if (watchVol && num % 2 == 0)
				{
					Dictionary<string, object> dictionary2 = Audio.State();
					string text3 = string.Join("|", dictionary2.Select((KeyValuePair<string, object> kv) =>
					{
						string key = kv.Key;
						object value = kv.Value;
						return key + "=" + ((value != null) ? value.ToString() : null);
					}));
					if (text3 != lastVolSig)
					{
						lastVolSig = text3;
						Send(new Dictionary<string, object>
						{
							{ "ev", "vol" },
							{ "d", dictionary2 }
						});
					}
				}
				if (watchApps && (num % 5 == 0 || Environment.TickCount - fastUntil < 0))
				{
					List<Apps.App> list = Apps.Scan(includeTray);
					string text4 = string.Join(";", list.Select((Apps.App a) => a.key + ":" + a.tray + ":" + string.Join(",", a.windows.Select((Dictionary<string, object> w) =>
					{
						string[] array = new string[5];
						object obj2 = w["h"];
						array[0] = ((obj2 != null) ? obj2.ToString() : null);
						array[1] = "/";
						object obj3 = w["min"];
						array[2] = ((obj3 != null) ? obj3.ToString() : null);
						array[3] = "/";
						object obj4 = w["title"];
						array[4] = ((obj4 != null) ? obj4.ToString() : null);
						return string.Concat(array);
					})) + "|" + string.Join(",", a.hidden.Select((Dictionary<string, object> w) =>
					{
						object obj2 = w["h"];
						string obj3 = ((obj2 != null) ? obj2.ToString() : null);
						object obj4 = w["title"];
						return obj3 + "/" + ((obj4 != null) ? obj4.ToString() : null);
					}))));
					if (text4 != lastAppsSig)
					{
						lastAppsSig = text4;
						Send(new Dictionary<string, object>
						{
							{ "ev", "apps" },
							{
								"d",
								AppsPayload(list)
							}
						});
					}
				}
				if (watchApps && (num % 4 == 0 || Environment.TickCount - fastUntil < 0))
				{
					List<Dictionary<string, object>> list2 = (lastFolderList = Folders.List());
					string text5 = string.Join(";", list2.Select((Dictionary<string, object> f) =>
					{
						string[] array = new string[7];
						object obj2 = f["h"];
						array[0] = ((obj2 != null) ? obj2.ToString() : null);
						array[1] = "/";
						object obj3 = f["min"];
						array[2] = ((obj3 != null) ? obj3.ToString() : null);
						array[3] = "/";
						object obj4 = f["title"];
						array[4] = ((obj4 != null) ? obj4.ToString() : null);
						array[5] = "/";
						object obj5 = f["path"];
						array[6] = ((obj5 != null) ? obj5.ToString() : null);
						return string.Concat(array);
					}));
					if (text5 != lastFoldersSig)
					{
						lastFoldersSig = text5;
						Send(new Dictionary<string, object>
						{
							{ "ev", "folders" },
							{ "d", list2 }
						});
					}
				}
				if (watchApps && lastFolderList != null && lastFolderList.Count > 0)
				{
					Folders.Tick(foregroundWindow, lastFolderList, (long h, string u) =>
					{
						Send(new Dictionary<string, object>
						{
							{ "ev", "fsnap" },
							{
								"d",
								new Dictionary<string, object>
								{
									{ "h", h },
									{ "u", u }
								}
							}
						});
					});
				}
				ShellOps.Enforce();
			}
			catch
			{
			}
			num++;
			Thread.Sleep(250);
		}
	}

	private static void MinWatch()
	{
		IntPtr intPtr = IntPtr.Zero;
		N.RECT r = default(N.RECT);
		bool flag = false;
		while (true)
		{
			try
			{
				if (watchApps)
				{
					if (intPtr != IntPtr.Zero)
					{
						if (!N.IsWindow(intPtr))
						{
							intPtr = IntPtr.Zero;
						}
						else if (N.IsIconic(intPtr))
						{
							long num = intPtr.ToInt64();
							bool flag2;
							lock (selfMin)
							{
								int value;
								flag2 = selfMin.TryGetValue(num, out value) && Environment.TickCount - value < 1500;
							}
							if (!flag2 & flag)
							{
								Send(new Dictionary<string, object>
								{
									{ "ev", "minimized" },
									{
										"d",
										new Dictionary<string, object>
										{
											{ "h", num },
											{
												"pid",
												N.Pid(intPtr)
											},
											{ "x", r.L },
											{ "y", r.T },
											{ "w", r.W },
											{ "hgt", r.H }
										}
									}
								});
							}
							intPtr = IntPtr.Zero;
							flag = false;
						}
						else if (N.DwmGetWindowAttribute(intPtr, 9, out r, Marshal.SizeOf(typeof(N.RECT))) == 0)
						{
							flag = true;
							WinSnap.NoteRect(intPtr);
						}
					}
					IntPtr foregroundWindow = N.GetForegroundWindow();
					if (foregroundWindow != IntPtr.Zero && foregroundWindow != intPtr && N.Pid(foregroundWindow) != Apps.ParentPid && !N.IsIconic(foregroundWindow) && Apps.IsAltTab(foregroundWindow))
					{
						intPtr = foregroundWindow;
						flag = N.DwmGetWindowAttribute(foregroundWindow, 9, out r, Marshal.SizeOf(typeof(N.RECT))) == 0;
					}
				}
			}
			catch
			{
			}
			Thread.Sleep(40);
		}
	}

	private static void Meter()
	{
		float num = 0f;
		while (true)
		{
			if (!meter)
			{
				Thread.Sleep(200);
				continue;
			}
			float num2 = Audio.Peak();
			num = Math.Max(num2, num * 0.82f);
			Send(new Dictionary<string, object>
			{
				{ "ev", "peak" },
				{
					"d",
					Math.Round(num2, 3)
				}
			});
			Thread.Sleep(33);
		}
	}

	[MTAThread]
	private static int Main(string[] args)
	{
		Console.OutputEncoding = new UTF8Encoding(false);
		Console.InputEncoding = new UTF8Encoding(false);
		if (Array.IndexOf(args, "--restore-anim") >= 0)
		{
			int num = Anim.SavedMin();
			Anim.SetMin((num < 0) ? 1 : num);
			return 0;
		}
		for (int i = 0; i < args.Length - 1; i++)
		{
			uint result;
			if (args[i] == "--parent" && uint.TryParse(args[i + 1], out result))
			{
				Apps.ParentPid = result;
			}
		}
		LaunchHold.RecoverAtStart();
		AppDomain.CurrentDomain.UnhandledException += (object o, UnhandledExceptionEventArgs e) =>
		{
			try
			{
				LaunchHold.RevealAll("helper crash");
				LiveThumb.Hide("helper crash");
			}
			catch
			{
			}
		};
		Thread thread = new Thread(Monitor);
		thread.IsBackground = true;
		thread.Start();
		Thread thread2 = new Thread(Meter);
		thread2.IsBackground = true;
		thread2.Start();
		Thread thread3 = new Thread(MinWatch);
		thread3.IsBackground = true;
		thread3.Start();
		Thread thread4 = new Thread(() =>
		{
			WinSnap.Loop((Dictionary<string, object> d) =>
			{
				Send(new Dictionary<string, object>
				{
					{ "ev", "wsnap" },
					{ "d", d }
				});
			});
		});
		thread4.IsBackground = true;
		thread4.Name = "winsnap";
		thread4.Start();
		NativeOps.StartMonitor();
		ClipboardWatch.Start();
		LiveWatch.Start();
		SmtcWatch.Start(new string[0]);
		if (Apps.ParentPid != 0)
		{
			Thread parentWatch = new Thread(() =>
			{
				try { Process.GetProcessById((int)Apps.ParentPid).WaitForExit(); } catch { }
				try { if (ShellOps.Hidden) ShellOps.Show(); LaunchHold.RevealAll("parent exited"); LiveThumb.Hide("parent exited"); WinKey.Stop(true); Anim.RestoreOnExit(); Glass.Shutdown(); } catch { }
				Environment.Exit(0);
			}) { IsBackground = true, Name = "parent-watch" };
			parentWatch.Start();
		}
		Send(new Dictionary<string, object>
		{
			{ "ev", "ready" },
			{ "d", 1 }
		});
		string text;
		while ((text = Console.In.ReadLine()) != null)
		{
			text = text.Trim();
			if (text.Length == 0)
			{
				continue;
			}
			Dictionary<string, object> m = null;
			try
			{
				m = J.Deserialize<Dictionary<string, object>>(text);
			}
			catch
			{
			}
			if (m == null)
			{
				continue;
			}
			object id = Arg(m, "id");
			string c = Convert.ToString(Arg(m, "c"));
			if (c == "glass.set")
			{
				m["_seq"] = ++glassSeq;
			}
			ThreadPool.QueueUserWorkItem((object _) =>
			{
				object value;
				try
				{
					value = Dispatch(c, m);
				}
				catch (Exception ex)
				{
					value = new Dictionary<string, object> { { "error", ex.Message } };
				}
				Send(new Dictionary<string, object>
				{
					{ "id", id },
					{ "r", value }
				});
			});
		}
		if (ShellOps.Hidden)
		{
			ShellOps.Show();
		}
		LaunchHold.RevealAll("ClearDock exited");
		LiveThumb.Hide("ClearDock exited");
		WinKey.Stop(true);
		Anim.RestoreOnExit();
		Glass.Shutdown();
		return 0;
	}
}
