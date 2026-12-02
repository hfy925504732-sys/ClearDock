using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

internal static class LaunchHold
{
	private delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int idObj, int idChild, uint thread, uint time);

	private struct MSG
	{
		public IntPtr h;

		public uint msg;

		public IntPtr w;

		public IntPtr l;

		public uint time;

		public int x;

		public int y;
	}

	private class Held
	{
		public long h;

		public int at;

		public bool shown;

		public bool reported;
	}

	private class Track
	{
		public long h;

		public uint pid;

		public int shownAt;

		public int movedAt;

		public int sentAt;

		public N.RECT r;

		public bool pending;
	}

	private class Follow
	{
		public uint pid;

		public string stem;

		public long h;

		public N.RECT r;

		public int until;

		public int goneAt;

		public bool gone;

		public IntPtr hook;

		public int succ;
	}

	private delegate void TimerProc(IntPtr h, uint msg, IntPtr id, uint t);

	private const int DWMWA_TRANSITIONS_FORCEDISABLED = 3;

	private static int dwmLogged;

	private const uint EVENT_OBJECT_CREATE = 32768u;

	private const uint EVENT_OBJECT_SHOW = 32770u;

	private const uint WINEVENT_OUTOFCONTEXT = 0u;

	private const uint WINEVENT_SKIPOWNPROCESS = 2u;

	private const int GWL_EXSTYLE = -20;

	private const long WS_EX_LAYERED = 524288L;

	private const long WS_EX_NOREDIRECTIONBITMAP = 2097152L;

	private const long WS_CHILD = 1073741824L;

	private const long WS_EX_TOOLWINDOW = 128L;

	public const int HoldMaxMs = 2500;

	private static readonly Dictionary<long, int> cand = new Dictionary<long, int>();

	public const int SettleQuietMs = 180;

	public const int SettleMaxMs = 1600;

	public const int FollowMs = 120000;

	public const int SuccWindowMs = 3000;

	private static readonly Dictionary<long, Track> tracks = new Dictionary<long, Track>();

	private static readonly Dictionary<uint, Follow> follows = new Dictionary<uint, Follow>();

	private static TimerProc tickCb = (IntPtr a, uint b, IntPtr c, uint d) =>
	{
		Tick();
	};

	private const uint EVENT_OBJECT_DESTROY = 32769u;

	private const uint EVENT_OBJECT_HIDE = 32771u;

	private const uint EVENT_OBJECT_LOCATIONCHANGE = 32779u;

	public static int Settles;

	public static int Succs;

	private static readonly object gate = new object();

	private static readonly Dictionary<long, Held> held = new Dictionary<long, Held>();

	private static string armStem = "";

	private static string armCls = "";

	private static int armUntil;

	private static bool armed;

	private static WinEventProc cb = OnEvent;

	private static Thread th;

	private static Timer dog;

	private static readonly string HeldFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "ClearDock", "held-windows.txt");

	private static readonly Dictionary<uint, string> stemOf = new Dictionary<uint, string>();

	public static int Holds;

	public static int Reveals;

	public static int Timeouts;

	[DllImport("user32.dll")]
	private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc fn, uint pid, uint tid, uint flags);

	[DllImport("user32.dll")]
	private static extern bool UnhookWinEvent(IntPtr h);

	[DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
	private static extern IntPtr SetWindowLongPtr(IntPtr h, int idx, IntPtr v);

	[DllImport("user32.dll")]
	private static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);

	[DllImport("user32.dll")]
	private static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte alpha, out uint flags);

	[DllImport("user32.dll")]
	private static extern bool RedrawWindow(IntPtr h, IntPtr rc, IntPtr rgn, uint flags);

	[DllImport("user32.dll")]
	private static extern IntPtr GetAncestor(IntPtr h, uint f);

	[DllImport("dwmapi.dll")]
	private static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);

	private static void Transitions(IntPtr h, bool off)
	{
		try
		{
			int v = (off ? 1 : 0);
			int num = DwmSetWindowAttribute(h, 3, ref v, 4);
			if (num != 0 && Interlocked.Increment(ref dwmLogged) <= 3)
			{
				Console.Error.WriteLine("[launch] DWMWA_TRANSITIONS_FORCEDISABLED=" + v + " hr=0x" + num.ToString("X8") + " (Windows may still animate this window)");
			}
		}
		catch
		{
		}
	}

	[DllImport("user32.dll")]
	private static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);

	[DllImport("user32.dll")]
	private static extern bool TranslateMessage(ref MSG m);

	[DllImport("user32.dll")]
	private static extern IntPtr DispatchMessage(ref MSG m);

	[DllImport("user32.dll")]
	private static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, TimerProc fn);

	public static object Arm(string stem, string cls, int ms)
	{
		lock (gate)
		{
			armStem = (stem ?? "").ToLowerInvariant();
			armCls = cls ?? "";
			armUntil = Environment.TickCount + Math.Max(500, Math.Min(10000, ms));
			armed = true;
		}
		Ensure();
		return new Dictionary<string, object> { 
		{
			"ok",
			th != null
		} };
	}

	public static void Disarm()
	{
		lock (gate)
		{
			armed = false;
		}
	}

	private static void Ensure()
	{
		if (th != null)
		{
			return;
		}
		ManualResetEvent ok = new ManualResetEvent(false);
		th = new Thread(() =>
		{
			IntPtr intPtr = SetWinEventHook(32768u, 32770u, IntPtr.Zero, cb, 0u, 0u, 2u);
			Console.Error.WriteLine((intPtr == IntPtr.Zero) ? "[launch] WinEvent hook FAILED — launches are not held" : "[launch] WinEvent hook installed");
			ok.Set();
			if (intPtr == IntPtr.Zero)
			{
				th = null;
			}
			else
			{
				SetTimer(IntPtr.Zero, IntPtr.Zero, 40u, tickCb);
				MSG m;
				while (GetMessage(out m, IntPtr.Zero, 0u, 0u) > 0)
				{
					TranslateMessage(ref m);
					DispatchMessage(ref m);
				}
				UnhookWinEvent(intPtr);
			}
		})
		{
			IsBackground = true,
			Name = "launchhold"
		};
		th.Start();
		ok.WaitOne(2000);
		if (dog == null)
		{
			dog = new Timer((object _) =>
			{
				Watchdog();
			}, null, 100, 100);
		}
	}

	private static string StemOf(uint pid)
	{
		lock (stemOf)
		{
			string value;
			if (stemOf.TryGetValue(pid, out value))
			{
				return value;
			}
		}
		long created;
		string text = Apps.Stem(N.ProcPathAndStart(pid, out created) ?? "");
		lock (stemOf)
		{
			if (stemOf.Count > 256)
			{
				stemOf.Clear();
			}
			stemOf[pid] = text;
			return text;
		}
	}

	private static void OnEvent(IntPtr hook, uint ev, IntPtr h, int idObj, int idChild, uint thread, uint time)
	{
		if (idObj != 0 || idChild != 0 || h == IntPtr.Zero)
		{
			return;
		}
		try
		{
			long x = h.ToInt64();
			switch (ev)
			{
			case 32768u:
			{
				bool flag4;
				lock (gate)
				{
					flag4 = armed && Environment.TickCount - armUntil < 0;
				}
				if (!flag4 || GetAncestor(h, 1u) != N.GetDesktopWindow())
				{
					break;
				}
				long num = N.Style(h);
				long num2 = N.ExStyle(h);
				if ((num & 0x40000000) != 0L || (num2 & 0x80) != 0L)
				{
					break;
				}
				string text2 = N.Class(h);
				string text3 = StemOf(N.Pid(h));
				string text4;
				string text5;
				lock (gate)
				{
					text4 = armStem;
					text5 = armCls;
				}
				if ((text5.Length > 0 && text2 != text5) || (text4.Length > 0 && text3 != text4) || (text5.Length == 0 && text4.Length == 0))
				{
					break;
				}
				if ((num2 & 0x280000) != 0L)
				{
					lock (gate)
					{
						cand[x] = Environment.TickCount;
						break;
					}
				}
				SetWindowLongPtr(h, -20, new IntPtr(num2 | 0x80000));
				if (!SetLayeredWindowAttributes(h, 0u, 0, 2u))
				{
					SetWindowLongPtr(h, -20, new IntPtr(num2));
					lock (gate)
					{
						cand[x] = Environment.TickCount;
						break;
					}
				}
				Transitions(h, true);
				lock (gate)
				{
					held[x] = new Held
					{
						h = x,
						at = Environment.TickCount
					};
				}
				Interlocked.Increment(ref Holds);
				SaveFile();
				break;
			}
			case 32770u:
			{
				bool flag;
				Held value;
				bool flag2;
				lock (gate)
				{
					flag = held.TryGetValue(x, out value);
					flag2 = !flag && cand.ContainsKey(x);
				}
				if (flag && value.reported)
				{
					break;
				}
				if (!flag && !flag2)
				{
					Successor(h, x, false);
				}
				else
				{
					if (!Apps.IsAltTab(h))
					{
						break;
					}
					bool flag3;
					lock (gate)
					{
						Follow value2;
						flag3 = follows.TryGetValue(N.Pid(h), out value2) && value2.h != x;
					}
					if (flag3)
					{
						if (flag)
						{
							value.reported = true;
						}
						else
						{
							lock (gate)
							{
								cand.Remove(x);
							}
						}
						if (!Successor(h, x, flag) & flag)
						{
							Reveal(x, "second window, not a successor");
						}
						break;
					}
					if (flag)
					{
						value.shown = true;
						value.reported = true;
					}
					else
					{
						lock (gate)
						{
							cand.Remove(x);
						}
					}
					lock (gate)
					{
						armed = false;
					}
					N.RECT r;
					Dictionary<string, object> value3 = RectOf(x, out r);
					uint pid = N.Pid(h);
					string text = StemOf(pid);
					Program.Send(new Dictionary<string, object>
					{
						{ "ev", "launchwin" },
						{
							"d",
							new Dictionary<string, object>
							{
								{ "h", x },
								{ "proc", text },
								{
									"cls",
									N.Class(h)
								},
								{ "held", flag },
								{ "rect", value3 }
							}
						}
					});
					StartTrack(x, pid, r);
					StartFollow(pid, text, x, r);
				}
				break;
			}
			case 32779u:
			{
				Track value4;
				lock (gate)
				{
					tracks.TryGetValue(x, out value4);
				}
				if (value4 != null)
				{
					N.RECT r2;
					RectOf(x, out r2);
					if (r2.L != value4.r.L || r2.T != value4.r.T || r2.R != value4.r.R || r2.B != value4.r.B)
					{
						value4.r = r2;
						value4.movedAt = Environment.TickCount;
						value4.pending = true;
					}
				}
				Follow follow2;
				lock (gate)
				{
					follow2 = follows.Values.FirstOrDefault((Follow v) => v.h == x);
				}
				if (follow2 != null && !N.IsIconic(h))
				{
					N.RECT r3;
					RectOf(x, out r3);
					if (r3.W > 40 && r3.H > 40)
					{
						follow2.r = r3;
					}
				}
				break;
			}
			case 32769u:
			case 32771u:
			{
				Follow follow;
				lock (gate)
				{
					follow = ((follows.Count == 0) ? null : follows.Values.FirstOrDefault((Follow v) => v.h == x));
				}
				if (follow != null && !follow.gone)
				{
					follow.gone = true;
					follow.goneAt = Environment.TickCount;
				}
				if (ev == 32769)
				{
					lock (gate)
					{
						tracks.Remove(x);
						cand.Remove(x);
						break;
					}
				}
				break;
			}
			}
		}
		catch
		{
		}
	}

	private static Dictionary<string, object> RectOf(long x, out N.RECT r)
	{
		r = default(N.RECT);
		List<object> list = Apps.Rects(new long[1] { x }, IntPtr.Zero)["rects"] as List<object>;
		Dictionary<string, object> dictionary = ((list != null && list.Count > 0) ? ((Dictionary<string, object>)list[0]) : null);
		if (dictionary != null)
		{
			int num = Convert.ToInt32(dictionary["x"]);
			int num2 = Convert.ToInt32(dictionary["y"]);
			r = new N.RECT
			{
				L = num,
				T = num2,
				R = num + Convert.ToInt32(dictionary["w"]),
				B = num2 + Convert.ToInt32(dictionary["hgt"])
			};
		}
		return dictionary;
	}

	private static Dictionary<string, object> RectDict(long x, N.RECT r)
	{
		return new Dictionary<string, object>
		{
			{ "h", x },
			{ "x", r.L },
			{ "y", r.T },
			{ "w", r.W },
			{ "hgt", r.H },
			{ "iconic", false }
		};
	}

	private static void StartTrack(long x, uint pid, N.RECT r)
	{
		int tickCount = Environment.TickCount;
		lock (gate)
		{
			tracks[x] = new Track
			{
				h = x,
				pid = pid,
				shownAt = tickCount,
				movedAt = tickCount,
				sentAt = tickCount,
				r = r
			};
		}
	}

	private static void StartFollow(uint pid, string stem, long x, N.RECT r)
	{
		Follow value;
		lock (gate)
		{
			follows.TryGetValue(pid, out value);
		}
		if (value == null)
		{
			IntPtr intPtr = SetWinEventHook(32771u, 32779u, IntPtr.Zero, cb, pid, 0u, 0u);
			if (intPtr == IntPtr.Zero)
			{
				Console.Error.WriteLine("[launch] follow hook for pid " + pid + " failed — size changes after show are not followed");
				return;
			}
			value = new Follow
			{
				pid = pid,
				stem = stem,
				hook = intPtr
			};
			lock (gate)
			{
				follows[pid] = value;
			}
		}
		value.h = x;
		value.r = r;
		value.gone = false;
		value.until = Environment.TickCount + 120000;
	}

	private static bool Successor(IntPtr h, long x, bool alreadyHeld)
	{
		Follow value;
		lock (gate)
		{
			if (follows.Count == 0)
			{
				return false;
			}
			follows.TryGetValue(N.Pid(h), out value);
		}
		if (value == null || value.h == x || value.succ >= 3)
		{
			return false;
		}
		if (GetAncestor(h, 1u) != N.GetDesktopWindow() || !Apps.IsAltTab(h))
		{
			return false;
		}
		N.RECT r;
		Dictionary<string, object> dictionary = RectOf(x, out r);
		if (dictionary == null || r.W < 120 || r.H < 90)
		{
			return false;
		}
		int tickCount = Environment.TickCount;
		bool flag = (value.gone || !N.IsWindow(new IntPtr(value.h)) || !N.IsWindowVisible(new IntPtr(value.h))) && (!value.gone || tickCount - value.goneAt <= 3000);
		bool flag2 = (double)r.W * (double)r.H >= 1.3 * Math.Max(1.0, (double)value.r.W * (double)value.r.H);
		if (!flag && !flag2)
		{
			return false;
		}
		long num = N.ExStyle(h);
		bool flag3 = alreadyHeld;
		if (!flag3 && (num & 0x280000) == 0L)
		{
			SetWindowLongPtr(h, -20, new IntPtr(num | 0x80000));
			if (SetLayeredWindowAttributes(h, 0u, 0, 2u))
			{
				flag3 = true;
				Transitions(h, true);
				lock (gate)
				{
					held[x] = new Held
					{
						h = x,
						at = tickCount,
						shown = true,
						reported = true
					};
				}
				Interlocked.Increment(ref Holds);
				SaveFile();
			}
			else
			{
				SetWindowLongPtr(h, -20, new IntPtr(num));
			}
		}
		Dictionary<string, object> value2 = RectDict(value.h, value.r);
		long h2 = value.h;
		value.succ++;
		Interlocked.Increment(ref Succs);
		Console.Error.WriteLine("[launch] " + value.stem + ": window " + h2 + " (" + value.r.W + "x" + value.r.H + ") → successor " + x + " (" + r.W + "x" + r.H + (flag3 ? ", held" : ", not holdable") + (flag ? ", login window gone" : ", bigger") + ")");
		Program.Send(new Dictionary<string, object>
		{
			{ "ev", "launchsucc" },
			{
				"d",
				new Dictionary<string, object>
				{
					{ "h", x },
					{ "proc", value.stem },
					{
						"cls",
						N.Class(h)
					},
					{ "held", flag3 },
					{ "rect", dictionary },
					{ "from", value2 },
					{ "fromH", h2 }
				}
			}
		});
		StartTrack(x, value.pid, r);
		StartFollow(value.pid, value.stem, x, r);
		return true;
	}

	private static void Tick()
	{
		try
		{
			int now = Environment.TickCount;
			List<object[]> list = new List<object[]>();
			List<Follow> list2 = new List<Follow>();
			lock (gate)
			{
				foreach (Track item in tracks.Values.ToList())
				{
					bool flag = now - item.movedAt >= 180;
					bool flag2 = now - item.shownAt >= 1600;
					if (item.pending)
					{
						item.pending = false;
						item.sentAt = now;
						list.Add(new object[3] { "launchmove", item.h, item.r });
					}
					if ((flag && now - item.shownAt >= 220) | flag2)
					{
						tracks.Remove(item.h);
						list.Add(new object[4]
						{
							"launchsettle",
							item.h,
							item.r,
							flag2 && !flag
						});
					}
				}
				foreach (Follow item2 in follows.Values.ToList())
				{
					if (now - item2.until >= 0)
					{
						follows.Remove(item2.pid);
						list2.Add(item2);
					}
				}
				foreach (long item3 in (from kv in cand
					where now - kv.Value > 10000
					select kv.Key).ToList())
				{
					cand.Remove(item3);
				}
			}
			foreach (Follow item4 in list2)
			{
				UnhookWinEvent(item4.hook);
			}
			foreach (object[] item5 in list)
			{
				N.RECT r = (N.RECT)item5[2];
				Dictionary<string, object> dictionary = new Dictionary<string, object>
				{
					{
						"h",
						(long)item5[1]
					},
					{
						"rect",
						RectDict((long)item5[1], r)
					}
				};
				if ((string)item5[0] == "launchsettle")
				{
					Interlocked.Increment(ref Settles);
					if ((bool)item5[3])
					{
						dictionary["capped"] = true;
					}
				}
				Program.Send(new Dictionary<string, object>
				{
					{
						"ev",
						(string)item5[0]
					},
					{ "d", dictionary }
				});
			}
		}
		catch
		{
		}
	}

	public static object Reveal(long x, string why)
	{
		bool flag;
		lock (gate)
		{
			flag = held.Remove(x);
		}
		if (!flag)
		{
			return new Dictionary<string, object>
			{
				{ "ok", false },
				{ "why", "not held" }
			};
		}
		Undo(new IntPtr(x));
		Interlocked.Increment(ref Reveals);
		SaveFile();
		if (why != "dock")
		{
			Console.Error.WriteLine("[launch] window " + x + " revealed (" + why + ")");
		}
		return new Dictionary<string, object> { { "ok", true } };
	}

	private static void Undo(IntPtr h)
	{
		if (!N.IsWindow(h))
		{
			return;
		}
		try
		{
			SetLayeredWindowAttributes(h, 0u, byte.MaxValue, 2u);
			Transitions(h, false);
			long num = N.ExStyle(h);
			SetWindowLongPtr(h, -20, new IntPtr(num & -524289));
			RedrawWindow(h, IntPtr.Zero, IntPtr.Zero, 1413u);
		}
		catch
		{
		}
	}

	private static void Watchdog()
	{
		List<long> list;
		lock (gate)
		{
			if (armed && Environment.TickCount - armUntil >= 0)
			{
				armed = false;
			}
			list = (from v in held.Values
				where Environment.TickCount - v.at > 2500 || !N.IsWindow(new IntPtr(v.h))
				select v.h).ToList();
		}
		foreach (long item in list)
		{
			Interlocked.Increment(ref Timeouts);
			Reveal(item, "watchdog " + 2500 + " ms");
		}
	}

	public static void RevealAll(string why)
	{
		List<long> list;
		lock (gate)
		{
			list = held.Keys.ToList();
		}
		foreach (long item in list)
		{
			Reveal(item, why);
		}
	}

	private static void SaveFile()
	{
		try
		{
			string text;
			lock (gate)
			{
				text = string.Join("\n", held.Keys);
			}
			if (text.Length == 0)
			{
				if (File.Exists(HeldFile))
				{
					File.Delete(HeldFile);
				}
			}
			else
			{
				Directory.CreateDirectory(Path.GetDirectoryName(HeldFile));
				File.WriteAllText(HeldFile, text);
			}
		}
		catch
		{
		}
	}

	public static void RecoverAtStart()
	{
		try
		{
			if (!File.Exists(HeldFile))
			{
				return;
			}
			string[] array = File.ReadAllLines(HeldFile);
			for (int i = 0; i < array.Length; i++)
			{
				long result;
				if (long.TryParse(array[i].Trim(), out result))
				{
					IntPtr h = new IntPtr(result);
					uint key;
					byte alpha;
					uint flags;
					if (N.IsWindow(h) && (N.ExStyle(h) & 0x80000) != 0L && GetLayeredWindowAttributes(h, out key, out alpha, out flags) && (flags & 2) != 0 && alpha == 0)
					{
						Undo(h);
						Console.Error.WriteLine("[launch] recovered window " + result + " left transparent by a previous run");
					}
				}
			}
			File.Delete(HeldFile);
		}
		catch
		{
		}
	}

	public static Dictionary<string, object> Stats()
	{
		lock (gate)
		{
			return new Dictionary<string, object>
			{
				{ "ok", true },
				{ "holds", Holds },
				{ "reveals", Reveals },
				{ "timeouts", Timeouts },
				{ "held", held.Count },
				{ "settles", Settles },
				{ "successors", Succs },
				{ "following", follows.Count }
			};
		}
	}
}
