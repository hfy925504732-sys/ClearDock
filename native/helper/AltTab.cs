using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;

internal static class AltTab
{
	private static readonly AltTabCore core;

	private static List<Dictionary<string, object>> list;

	private static readonly Dictionary<long, KeyValuePair<uint, string>> exeCache;

	private static Timer dog;

	private static readonly uint me;

	public static int Opens;

	public static int Fallbacks;

	public static int Commits;

	public static bool Wanted
	{
		get
		{
			return core.Enabled;
		}
	}

	static AltTab()
	{
		core = new AltTabCore();
		list = new List<Dictionary<string, object>>();
		exeCache = new Dictionary<long, KeyValuePair<uint, string>>();
		me = (uint)Process.GetCurrentProcess().Id;
		core.Enabled = false;
	}

	public static object Set(bool on)
	{
		lock (core)
		{
			core.SetEnabled(on);
		}
		object result = WinKey.SetAltTab(on);
		Console.Error.WriteLine("[alttab] takeover " + (on ? "on" : "off") + " (hook " + WinKey.Status + ")");
		return result;
	}

	public static void Ack(int seq)
	{
		lock (core)
		{
			core.Ack(seq);
		}
	}

	public static void Sel(int seq, int sel)
	{
		lock (core)
		{
			if (seq == core.Seq && sel >= 0 && sel < core.Count)
			{
				core.Sel = sel;
			}
		}
	}

	public static bool OnKey(uint vk, bool down, uint time)
	{
		bool flag = false;
		if (down && vk == 9 && core.State != AltTabCore.St.Active)
		{
			try
			{
				int state;
				if (N.SHQueryUserNotificationState(out state) == 0 && state == 3)
				{
					flag = true;
				}
			}
			catch
			{
			}
		}
		AltTabCore.Out obj2;
		int seq;
		lock (core)
		{
			obj2 = core.Key(vk, down, time, flag);
			seq = core.Seq;
			int sel = core.Sel;
		}
		if (obj2.MaskAltUp)
		{
			WinKey.Inject(new ushort[3]
			{
				255,
				255,
				(ushort)vk
			}, new bool[3] { false, true, true });
		}
		if (obj2.Ev != null)
		{
			string ev = obj2.Ev;
			int dir = obj2.Dir;
			ThreadPool.QueueUserWorkItem((object _) =>
			{
				Handle(ev, dir, seq);
			});
		}
		if (obj2.Ev == "open")
		{
			EnsureDog();
		}
		if ((flag & down) && vk == 9)
		{
			ThreadPool.QueueUserWorkItem((object _) =>
			{
				Console.Error.WriteLine("[alttab] exclusive fullscreen game in front → native Alt+Tab");
			});
		}
		return obj2.Swallow;
	}

	private static void EnsureDog()
	{
		if (dog == null)
		{
			dog = new Timer((object _) =>
			{
				Tick();
			}, null, 20, 20);
		}
	}

	private static void Tick()
	{
		AltTabCore.Out obj;
		bool flag;
		lock (core)
		{
			obj = core.Tick((uint)Environment.TickCount);
			flag = core.State != AltTabCore.St.Active;
		}
		if (obj.Ev == "fallback")
		{
			Interlocked.Increment(ref Fallbacks);
			if (obj.InjectTab)
			{
				WinKey.Inject(new ushort[2] { 9, 9 }, new bool[2] { false, true });
			}
			Console.Error.WriteLine("[alttab] Dock did not answer within " + 150u + " ms → native Alt+Tab (fallback #" + Fallbacks + ")");
			Program.Send(new Dictionary<string, object>
			{
				{ "ev", "alttab" },
				{
					"d",
					new Dictionary<string, object> { { "act", "fallback" } }
				}
			});
		}
		if (flag && dog != null)
		{
			Timer timer = dog;
			dog = null;
			timer.Dispose();
		}
	}

	private static void Handle(string ev, int dir, int seq)
	{
		try
		{
			switch (ev)
			{
			case "open":
			{
				Stopwatch stopwatch = Stopwatch.StartNew();
				List<Dictionary<string, object>> list = Build();
				int sel2;
				lock (core)
				{
					if (seq != core.Seq)
					{
						break;
					}
					AltTab.list = list;
					core.SetList(list.Count);
					if (dir < 0 && list.Count > 1)
					{
						core.Sel = list.Count - 1;
					}
					sel2 = core.Sel;
				}
				Interlocked.Increment(ref Opens);
				Send("open", new Dictionary<string, object>
				{
					{ "seq", seq },
					{ "sel", sel2 },
					{ "list", list },
					{ "ms", stopwatch.ElapsedMilliseconds }
				});
				break;
			}
			case "step":
			{
				int sel3;
				lock (core)
				{
					sel3 = core.Sel;
				}
				Send("step", new Dictionary<string, object>
				{
					{ "seq", seq },
					{ "dir", dir },
					{ "sel", sel3 }
				});
				break;
			}
			case "cancel":
				Send("cancel", new Dictionary<string, object> { { "seq", seq } });
				break;
			case "commit":
			{
				Dictionary<string, object> dictionary = null;
				int sel;
				lock (core)
				{
					sel = core.Sel;
					if (sel >= 0 && sel < AltTab.list.Count)
					{
						dictionary = AltTab.list[sel];
					}
				}
				Send("commit", new Dictionary<string, object>
				{
					{ "seq", seq },
					{ "sel", sel },
					{
						"h",
						(dictionary == null) ? ((object)0L) : dictionary["h"]
					}
				});
				if (dictionary != null)
				{
					Activate((long)dictionary["h"], (string)dictionary["exe"], "commit");
				}
				break;
			}
			}
		}
		catch (Exception ex)
		{
			Console.Error.WriteLine("[alttab] " + ev + " failed: " + ex.Message);
		}
	}

	private static void Send(string act, Dictionary<string, object> d)
	{
		d["act"] = act;
		Program.Send(new Dictionary<string, object>
		{
			{ "ev", "alttab" },
			{ "d", d }
		});
	}

	public static object Pick(int seq, long h, string exe)
	{
		lock (core)
		{
			if (seq == core.Seq)
			{
				core.ClosedByDock();
			}
		}
		return Activate(h, exe, "click");
	}

	private static object Activate(long h, string exe, string why)
	{
		int dropped;
		long[] array = Apps.OwnedOnly(new long[1] { h }, exe, out dropped);
		if (array.Length == 0)
		{
			Console.Error.WriteLine("[alttab] " + why + ": window " + h + " no longer belongs to " + Apps.Stem(exe) + " — not activated");
			return new Dictionary<string, object>
			{
				{ "ok", false },
				{ "why", "owner" }
			};
		}
		Interlocked.Increment(ref Commits);
		return Apps.Toggle(array, IntPtr.Zero, true);
	}

	private static List<Dictionary<string, object>> Build()
	{
		List<AltTabCore.Win32Info> z = new List<AltTabCore.Win32Info>();
		Dictionary<long, Dictionary<string, object>> info = new Dictionary<long, Dictionary<string, object>>();
		long foreground = N.GetForegroundWindow().ToInt64();
		HashSet<long> alive = new HashSet<long>();
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			long num = h.ToInt64();
			try
			{
				if (!Apps.IsAltTab(h))
				{
					return true;
				}
				uint num2 = N.Pid(h);
				alive.Add(num);
				bool own = num2 == me || num2 == Apps.ParentPid;
				string text;
				lock (exeCache)
				{
					KeyValuePair<uint, string> value;
					text = ((!exeCache.TryGetValue(num, out value) || value.Key != num2) ? null : value.Value);
				}
				if (text == null)
				{
					text = Apps.ExeOfWindow(h) ?? "";
					lock (exeCache)
					{
						exeCache[num] = new KeyValuePair<uint, string>(num2, text);
					}
				}
				if (Apps.Stem(text) == "cleardock")
				{
					own = true;
				}
				z.Add(new AltTabCore.Win32Info
				{
					H = num,
					Listable = true,
					Exe = text,
					Own = own
				});
				info[num] = new Dictionary<string, object>
				{
					{ "h", num },
					{
						"title",
						N.Text(h)
					},
					{ "exe", text },
					{
						"proc",
						Apps.Stem(text)
					},
					{
						"min",
						N.IsIconic(h)
					},
					{
						"folder",
						N.Class(h) == "CabinetWClass"
					}
				};
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		lock (exeCache)
		{
			foreach (long item in exeCache.Keys.Where((long k) => !alive.Contains(k)).ToList())
			{
				exeCache.Remove(item);
			}
		}
		List<long> list = AltTabCore.Mru(z, foreground);
		List<Dictionary<string, object>> list2 = list.Select((long h) => info[h]).ToList();
		try
		{
			List<object> list3 = Apps.Rects(list.ToArray(), IntPtr.Zero)["rects"] as List<object>;
			if (list3 != null)
			{
				foreach (Dictionary<string, object> r in list3)
				{
					Dictionary<string, object> dictionary = list2.FirstOrDefault((Dictionary<string, object> i) => (long)i["h"] == (long)r["h"]);
					if (dictionary != null)
					{
						dictionary["rect"] = new object[4]
						{
							r["x"],
							r["y"],
							r["w"],
							r["hgt"]
						};
					}
				}
			}
		}
		catch
		{
		}
		return list2;
	}

	public static Dictionary<string, object> Stats()
	{
		lock (core)
		{
			return new Dictionary<string, object>
			{
				{ "ok", true },
				{ "on", core.Enabled },
				{
					"state",
					core.State.ToString()
				},
				{ "opens", Opens },
				{ "fallbacks", Fallbacks },
				{ "commits", Commits },
				{
					"hook",
					WinKey.Status
				}
			};
		}
	}

	public static object Peek()
	{
		return Build();
	}
}
