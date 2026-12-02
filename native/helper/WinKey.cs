using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

internal static class WinKey
{
	private delegate IntPtr LLProc(int code, IntPtr wParam, IntPtr lParam);

	private struct KBD
	{
		public uint vk;

		public uint scan;

		public uint flags;

		public uint time;

		public IntPtr extra;
	}

	private struct KEYBDINPUT
	{
		public ushort wVk;

		public ushort wScan;

		public uint dwFlags;

		public uint time;

		public IntPtr extra;
	}

	private struct INPUT
	{
		public uint type;

		public UNION u;
	}

	[StructLayout(LayoutKind.Explicit)]
	private struct UNION
	{
		[FieldOffset(0)]
		public KEYBDINPUT ki;

		[FieldOffset(0)]
		public MOUSEPAD pad;
	}

	private struct MOUSEPAD
	{
		public int dx;

		public int dy;

		public uint data;

		public uint flags;

		public uint time;

		public IntPtr extra;
	}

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

	private const int WH_KEYBOARD_LL = 13;

	private const int WM_KEYDOWN = 256;

	private const int WM_KEYUP = 257;

	private const int WM_SYSKEYDOWN = 260;

	private const int WM_SYSKEYUP = 261;

	private const uint LLKHF_INJECTED = 16u;

	private const uint KEYEVENTF_KEYUP = 2u;

	private const uint VK_LWIN = 91u;

	private const uint VK_RWIN = 92u;

	private static LLProc proc = Hook;

	private static IntPtr hook = IntPtr.Zero;

	private static Thread th;

	private static uint tid;

	private static volatile bool enabled;

	private static volatile bool ctrl2;

	private static volatile bool altTab;

	private static bool ctrlDown;

	private static bool ctrlOther;

	private static uint ctrlUpAt;

	private static int ctrlTaps;

	private static bool winDown;

	private static bool other;

	private static uint downVk;

	public static volatile string Status = "off";

	public static int Taps = 0;

	[DllImport("user32.dll", SetLastError = true)]
	private static extern IntPtr SetWindowsHookEx(int id, LLProc fn, IntPtr mod, uint tid);

	[DllImport("user32.dll")]
	private static extern bool UnhookWindowsHookEx(IntPtr h);

	[DllImport("user32.dll")]
	private static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);

	[DllImport("user32.dll")]
	private static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);

	[DllImport("user32.dll")]
	private static extern bool PostThreadMessage(uint tid, uint msg, IntPtr w, IntPtr l);

	[DllImport("user32.dll", SetLastError = true)]
	private static extern uint SendInput(uint n, INPUT[] inp, int size);

	[DllImport("kernel32.dll")]
	private static extern IntPtr GetModuleHandle(string n);

	[DllImport("kernel32.dll")]
	private static extern uint GetCurrentThreadId();

	public static object SetCtrl2(bool on)
	{
		ctrl2 = on;
		ctrlTaps = 0;
		if (on)
		{
			Ensure();
		}
		else if (!enabled && !altTab)
		{
			Stop();
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				Status == "on" || !on
			},
			{
				"status",
				on ? Status : "off"
			}
		};
	}

	public static object Set(bool on)
	{
		enabled = on;
		if (on)
		{
			Ensure();
		}
		else if (!ctrl2 && !altTab)
		{
			Stop();
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				Status == "on" || !on
			},
			{
				"status",
				on ? Status : "off"
			}
		};
	}

	public static object SetAltTab(bool on)
	{
		altTab = on;
		if (on)
		{
			Ensure();
		}
		else if (!enabled && !ctrl2)
		{
			Stop();
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				Status == "on" || !on
			},
			{
				"status",
				on ? Status : "off"
			}
		};
	}

	public static void Inject(ushort[] vks, bool[] up)
	{
		INPUT[] array = new INPUT[vks.Length];
		for (int i = 0; i < vks.Length; i++)
		{
			array[i].type = 1u;
			array[i].u.ki.wVk = vks[i];
			if (up[i])
			{
				array[i].u.ki.dwFlags = 2u;
			}
		}
		SendInput((uint)array.Length, array, Marshal.SizeOf(typeof(INPUT)));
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
			tid = GetCurrentThreadId();
			hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0u);
			if (hook == IntPtr.Zero)
			{
				Status = "hook install FAILED (GetLastError " + Marshal.GetLastWin32Error() + ") — security software may block keyboard hooks; Ctrl+Alt+Space still works";
				Console.Error.WriteLine("[winkey] " + Status);
				ok.Set();
				th = null;
			}
			else
			{
				Status = "on";
				Console.Error.WriteLine("[winkey] hook installed");
				ok.Set();
				MSG m;
				while (GetMessage(out m, IntPtr.Zero, 0u, 0u) > 0)
				{
				}
				UnhookWindowsHookEx(hook);
				hook = IntPtr.Zero;
				Status = "off";
				Console.Error.WriteLine("[winkey] hook removed");
			}
		})
		{
			IsBackground = true,
			Name = "winkey"
		};
		th.Start();
		ok.WaitOne(3000);
	}

	public static void Stop(bool force = false)
	{
		if (force)
		{
			enabled = false;
			ctrl2 = false;
			altTab = false;
		}
		else if (enabled || ctrl2 || altTab)
		{
			return;
		}
		Thread thread = th;
		th = null;
		if (thread != null && tid != 0)
		{
			PostThreadMessage(tid, 18u, IntPtr.Zero, IntPtr.Zero);
			thread.Join(1500);
		}
	}

	private static IntPtr Hook(int code, IntPtr wParam, IntPtr lParam)
	{
		if (code >= 0)
		{
			try
			{
				KBD kBD = (KBD)Marshal.PtrToStructure(lParam, typeof(KBD));
				if ((kBD.flags & 0x10) == 0)
				{
					int num = wParam.ToInt32();
					bool flag = num == 256 || num == 260;
					bool flag2 = num == 257 || num == 261;
					bool flag3 = kBD.vk == 91 || kBD.vk == 92;
					bool flag4 = kBD.vk == 162 || kBD.vk == 163 || kBD.vk == 17;
					if (altTab && (flag | flag2) && AltTab.OnKey(kBD.vk, flag, kBD.time))
					{
						return (IntPtr)1;
					}
					if (ctrl2)
					{
						if (flag4 & flag)
						{
							if (!ctrlDown)
							{
								ctrlDown = true;
								ctrlOther = false;
							}
						}
						else if (!flag4 & flag)
						{
							ctrlOther = true;
							ctrlTaps = 0;
						}
						else if ((flag4 & flag2) && ctrlDown)
						{
							ctrlDown = false;
							if (ctrlOther)
							{
								ctrlTaps = 0;
							}
							else
							{
								if (ctrlTaps == 1 && kBD.time - ctrlUpAt <= 400)
								{
									ctrlTaps = 0;
									ThreadPool.QueueUserWorkItem((object _) =>
									{
										Program.Send(new Dictionary<string, object> { { "ev", "ctrl2" } });
									});
								}
								else
								{
									ctrlTaps = 1;
								}
								ctrlUpAt = kBD.time;
							}
						}
					}
					if (flag3 & flag)
					{
						if (!winDown)
						{
							winDown = true;
							other = false;
							downVk = kBD.vk;
						}
					}
					else if ((!flag3 & flag) && winDown)
					{
						other = true;
					}
					else if ((flag3 & flag2) && winDown)
					{
						bool num2 = !other && kBD.vk == downVk;
						winDown = false;
						other = false;
						if (num2 && enabled)
						{
							INPUT[] array = new INPUT[3];
							array[0].type = 1u;
							array[0].u.ki.wVk = 255;
							array[1].type = 1u;
							array[1].u.ki.wVk = 255;
							array[1].u.ki.dwFlags = 2u;
							array[2].type = 1u;
							array[2].u.ki.wVk = (ushort)kBD.vk;
							array[2].u.ki.dwFlags = 2u;
							SendInput(3u, array, Marshal.SizeOf(typeof(INPUT)));
							Interlocked.Increment(ref Taps);
							ThreadPool.QueueUserWorkItem((object _) =>
							{
								Program.Send(new Dictionary<string, object> { { "ev", "winkey" } });
							});
							return (IntPtr)1;
						}
					}
				}
			}
			catch
			{
			}
		}
		return CallNextHookEx(hook, code, wParam, lParam);
	}
}
