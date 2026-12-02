using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

internal static class DwmGlass
{
	public struct ReadBack
	{
		public bool ok;

		public int flags;

		public int owner;

		public int subCount;

		public long hwnd;

		public float cx;

		public float cy;

		public float hw;

		public float hh;

		public float r;

		public float bl;

		public float bt;

		public float br;

		public float bb;

		public long rc;
	}

	public struct Shape
	{
		public float cx;

		public float cy;

		public float hw;

		public float hh;

		public float r;
	}

	public struct Look
	{
		public float refract;

		public float bevel;

		public float disp;

		public float frost;

		public float tint;

		public float highlight;

		public float shadow;

		public float smoothK;

		public float rimSoft;

		public float profile;

		public float fade;
	}

	public struct Live
	{
		public float px;

		public float py;

		public float hover;

		public float press;

		public float lift;

		public float stretchX;

		public float stretchY;

		public float time;
	}

	private const string Name = "Local\\ClearDock.DwmGlass.v3";

	private const uint Magic = 1195656259u;

	private const uint Version = 3u;

	public const int MaxSlots = 16;

	public const int MaxSub = 4;

	private const int O_magic = 0;

	private const int O_version = 4;

	private const int O_size = 8;

	private const int O_dllState = 24;

	private const int O_dllHeartbeat = 40;

	private const int O_mode = 48;

	private const int O_repaintMask = 112;

	private const int O_slots = 136;

	private const int SlotSize = 280;

	private const int S_seq = 0;

	private const int S_flags = 4;

	private const int S_hwnd = 8;

	private const int S_owner = 16;

	private const int S_subCount = 20;

	private const int S_floats = 24;

	private const int S_sub = 120;

	private const int S_renderCount = 248;

	private const int S_lastTick = 256;

	private static IntPtr map = IntPtr.Zero;

	private static IntPtr view = IntPtr.Zero;

	private static readonly object gate = new object();

	public static string Info = "";

	private static readonly HashSet<int> held = new HashSet<int>();

	private static readonly int MyPid = Process.GetCurrentProcess().Id;

	private const string TaskName = "ClearDock\\DwmGlass";

	private const int O_injectorPid = 16;

	private const int O_unloadRequested = 20;

	private static bool taskKnown;

	private static long taskCheckedAt;

	private static bool taskCached;

	private static bool taskCurrent;

	public static int HeldCount
	{
		get
		{
			lock (gate)
			{
				return held.Count;
			}
		}
	}

	public static string HostExe
	{
		get
		{
			return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "dwmglass", "ClearDockDwmGlass.exe");
		}
	}

	private static string SecureDir
	{
		get
		{
			return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "ClearDock DWM Glass");
		}
	}

	private static string StateIni
	{
		get
		{
			string text = Path.Combine(SecureDir, "state.ini");
			if (!File.Exists(text))
			{
				return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "ClearDock\\dwmglass\\state.ini");
			}
			return text;
		}
	}

	private static string Schtasks
	{
		get
		{
			return Path.Combine(Environment.SystemDirectory, "schtasks.exe");
		}
	}

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
	private static extern IntPtr OpenFileMapping(uint access, bool inherit, string name);

	[DllImport("kernel32.dll", SetLastError = true)]
	private static extern IntPtr MapViewOfFile(IntPtr h, uint access, uint hi, uint lo, UIntPtr bytes);

	[DllImport("kernel32.dll")]
	private static extern bool UnmapViewOfFile(IntPtr p);

	[DllImport("kernel32.dll")]
	private static extern bool CloseHandle(IntPtr h);

	[DllImport("kernel32.dll")]
	private static extern ulong GetTickCount64();

	private static bool Open()
	{
		if (view != IntPtr.Zero)
		{
			if (Marshal.ReadInt32(view, 0) == 1195656259)
			{
				return true;
			}
			Close();
		}
		map = OpenFileMapping(6u, false, "Local\\ClearDock.DwmGlass.v3");
		if (map == IntPtr.Zero)
		{
			Info = "no section (host not running)";
			return false;
		}
		view = MapViewOfFile(map, 6u, 0u, 0u, UIntPtr.Zero);
		if (view == IntPtr.Zero)
		{
			Info = "map failed " + Marshal.GetLastWin32Error();
			CloseHandle(map);
			map = IntPtr.Zero;
			return false;
		}
		if (Marshal.ReadInt32(view, 0) != 1195656259 || Marshal.ReadInt32(view, 4) != 3)
		{
			Info = "section version mismatch";
			Close();
			return false;
		}
		return true;
	}

	private static void Close()
	{
		if (view != IntPtr.Zero)
		{
			UnmapViewOfFile(view);
		}
		if (map != IntPtr.Zero)
		{
			CloseHandle(map);
		}
		view = (map = IntPtr.Zero);
	}

	public static bool Available(out string why)
	{
		lock (gate)
		{
			if (!Open())
			{
				why = Info;
				return false;
			}
			int num = Marshal.ReadInt32(view, 24);
			long num2 = Marshal.ReadInt64(view, 40);
			int num3 = Marshal.ReadInt32(view, 48);
			ulong tickCount = GetTickCount64();
			if (num != 2)
			{
				why = "module state " + num;
				return false;
			}
			if (num2 == 0L || (ulong)((long)tickCount - num2) > 1500uL)
			{
				why = "module heartbeat stale";
				return false;
			}
			if (num3 != 1)
			{
				why = "probe mode";
				return false;
			}
			why = "ok";
			return true;
		}
	}

	public static uint SlotColor(int slot)
	{
		return (uint)(0x2FC80000 | (16 + 4 * slot << 8) | 0x5A);
	}

	private static IntPtr SlotPtr(int i)
	{
		return view + 136 + i * 280;
	}

	public static int Claim()
	{
		lock (gate)
		{
			if (!Open())
			{
				return -1;
			}
			int myPid = MyPid;
			for (int i = 1; i < 16; i++)
			{
				if (!held.Contains(i))
				{
					IntPtr intPtr = SlotPtr(i);
					int num = Marshal.ReadInt32(intPtr, 16);
					if (num == myPid || ((num == 0 || !ProcessAlive(num)) && CmpXchgAt(intPtr, 16, myPid, num) == num))
					{
						BeginWrite(intPtr);
						Marshal.WriteInt32(intPtr, 4, 0);
						Marshal.WriteInt64(intPtr, 8, 0L);
						Marshal.WriteInt32(intPtr, 20, 0);
						EndWrite(intPtr);
						held.Add(i);
						return i;
					}
				}
			}
			return -1;
		}
	}

	public static void Release(int slot)
	{
		lock (gate)
		{
			if (slot >= 1 && Open())
			{
				IntPtr intPtr = SlotPtr(slot);
				held.Remove(slot);
				if (Marshal.ReadInt32(intPtr, 16) == MyPid)
				{
					BeginWrite(intPtr);
					Marshal.WriteInt32(intPtr, 4, 0);
					EndWrite(intPtr);
					Marshal.WriteInt32(intPtr, 16, 0);
				}
			}
		}
	}

	public static ReadBack Read(int slot)
	{
		ReadBack result = default(ReadBack);
		lock (gate)
		{
			if (slot < 1 || slot >= 16 || !Open())
			{
				return result;
			}
			IntPtr intPtr = SlotPtr(slot);
			for (int i = 0; i < 4; i++)
			{
				int num = Marshal.ReadInt32(intPtr, 0);
				if ((num & 1) == 0)
				{
					result.flags = Marshal.ReadInt32(intPtr, 4);
					result.owner = Marshal.ReadInt32(intPtr, 16);
					result.subCount = Marshal.ReadInt32(intPtr, 20);
					result.hwnd = Marshal.ReadInt64(intPtr, 8);
					result.cx = ReadF(intPtr, 120);
					result.cy = ReadF(intPtr, 124);
					result.hw = ReadF(intPtr, 128);
					result.hh = ReadF(intPtr, 132);
					result.r = ReadF(intPtr, 136);
					result.bl = ReadF(intPtr, 264);
					result.bt = ReadF(intPtr, 268);
					result.br = ReadF(intPtr, 272);
					result.bb = ReadF(intPtr, 276);
					result.rc = Marshal.ReadInt64(intPtr, 248);
					if (Marshal.ReadInt32(intPtr, 0) == num)
					{
						result.ok = true;
						break;
					}
				}
			}
			return result;
		}
	}

	private static float ReadF(IntPtr p, int off)
	{
		return BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(p, off)), 0);
	}

	public static long RenderCount(int slot)
	{
		lock (gate)
		{
			if (slot < 0 || !Open())
			{
				return -1L;
			}
			return Marshal.ReadInt64(SlotPtr(slot), 248);
		}
	}

	public static int TakeRepaint(int[] slots)
	{
		lock (gate)
		{
			if (!Open())
			{
				return 0;
			}
			int num = 0;
			foreach (int num2 in slots)
			{
				if (num2 > 0 && num2 < 16)
				{
					num |= 1 << num2;
				}
			}
			int num3 = Marshal.ReadInt32(view, 112) & num;
			if (num3 != 0)
			{
				int num4;
				int value;
				do
				{
					num4 = VolatileReadAt(view, 112);
					value = num4 & ~num3;
				}
				while (CmpXchgAt(view, 112, value, num4) != num4);
			}
			return num3;
		}
	}

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
	private static extern int GetPrivateProfileIntW(string sec, string key, int def, string file);

	private static int RunHidden(string exe, string args, int ms)
	{
		try
		{
			using (Process process = Process.Start(new ProcessStartInfo(exe, args)
			{
				UseShellExecute = false,
				CreateNoWindow = true,
				RedirectStandardOutput = true,
				RedirectStandardError = true
			}))
			{
				process.StandardOutput.ReadToEndAsync();
				process.StandardError.ReadToEndAsync();
				if (!process.WaitForExit(ms))
				{
					try
					{
						process.Kill();
					}
					catch
					{
					}
					return -2;
				}
				return process.ExitCode;
			}
		}
		catch
		{
			return -1;
		}
	}

	private static bool FilesByteEqual(string a, string b)
	{
		try
		{
			if (!File.Exists(a) || !File.Exists(b)) return false;
			var ia = new FileInfo(a);
			var ib = new FileInfo(b);
			if (ia.Length != ib.Length) return false;
			byte[] ba = File.ReadAllBytes(a);
			byte[] bb = File.ReadAllBytes(b);
			if (ba.Length != bb.Length) return false;
			for (int i = 0; i < ba.Length; i++) if (ba[i] != bb[i]) return false;
			return true;
		}
		catch
		{
			return false;
		}
	}

	public static bool TaskInstalled(bool fresh)
	{
		if (!fresh && taskKnown && Environment.TickCount - taskCheckedAt < 15000)
		{
			return taskCached && taskCurrent;
		}
		taskCached = RunHidden(Schtasks, "/Query /TN \"ClearDock\\DwmGlass\"", 8000) == 0;
		if (taskCached && File.Exists(HostExe))
		{
			// ClearDockDwmGlass.exe 清单带 requireAdministrator，普通用户权限下直接 CreateProcess(--check-task) 会报 740 失败；
			// 直接校验 Program Files\ClearDock DWM Glass 中已部署的二进制与当前包一致，免提权即可准确识别授权状态
			string progDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "ClearDock DWM Glass");
			string deployedExe = Path.Combine(progDir, "ClearDockDwmGlass.exe");
			string deployedDll = Path.Combine(progDir, "cddwmglass.dll");
			string srcDll = Path.Combine(Path.GetDirectoryName(HostExe) ?? "", "cddwmglass.dll");
			if (FilesByteEqual(HostExe, deployedExe) && (!File.Exists(srcDll) || FilesByteEqual(srcDll, deployedDll)))
			{
				taskCurrent = true;
			}
			else
			{
				taskCurrent = RunHidden(HostExe, "--check-task", 15000) == 0;
			}
		}
		else
		{
			taskCurrent = false;
		}
		taskKnown = true;
		taskCheckedAt = Environment.TickCount;
		return taskCached && taskCurrent;
	}

	public static Dictionary<string, object> HostState(bool fresh)
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object>();
		string why;
		bool flag = Available(out why);
		bool flag2 = false;
		lock (gate)
		{
			if (Open())
			{
				int num = Marshal.ReadInt32(view, 16);
				int num2 = Marshal.ReadInt32(view, 24);
				flag2 = num != 0 && ProcessAlive(num) && (num2 == 1 || num2 == 2);
			}
		}
		dictionary["available"] = flag;
		dictionary["why"] = why;
		dictionary["hostRunning"] = flag2;
		dictionary["hostExe"] = File.Exists(HostExe);
		dictionary["task"] = TaskInstalled(fresh);
		dictionary["taskRegistered"] = taskCached;
		dictionary["disabled"] = GetPrivateProfileIntW("state", "disabled", 0, StateIni) != 0;
		dictionary["strikes"] = GetPrivateProfileIntW("state", "strikes", 0, StateIni);
		return dictionary;
	}

	public static int StartHost()
	{
		return RunHidden(Schtasks, "/Run /TN \"ClearDock\\DwmGlass\"", 10000);
	}

	public static bool StopHost()
	{
		lock (gate)
		{
			if (!Open())
			{
				return false;
			}
			Marshal.WriteInt32(view, 20, 1);
			return true;
		}
	}

	public static string InstallTask()
	{
		if (!File.Exists(HostExe))
		{
			return "missing " + HostExe;
		}
		try
		{
			using (Process process = Process.Start(new ProcessStartInfo(HostExe, "--install-task")
			{
				UseShellExecute = true,
				Verb = "runas",
				WindowStyle = ProcessWindowStyle.Hidden
			}))
			{
				process.WaitForExit(60000);
				taskKnown = false;
				return (process.ExitCode == 0) ? "ok" : ("exit " + process.ExitCode);
			}
		}
		catch (Win32Exception ex)
		{
			if (ex.NativeErrorCode == 1223) return "cancelled";
			return "error " + ex.Message;
		}
		catch (Exception ex2)
		{
			return "error " + ex2.Message;
		}
	}

	public static bool Write(int slot, IntPtr hwnd, Shape[] subs, Look l, Live v)
	{
		lock (gate)
		{
			if (slot < 1 || !Open() || subs == null || subs.Length == 0)
			{
				return false;
			}
			if (!held.Contains(slot))
			{
				return false;
			}
			IntPtr intPtr = SlotPtr(slot);
			BeginWrite(intPtr);
			Marshal.WriteInt32(intPtr, 4, 1);
			Marshal.WriteInt64(intPtr, 8, hwnd.ToInt64());
			Marshal.WriteInt32(intPtr, 16, MyPid);
			Marshal.WriteInt32(intPtr, 20, Math.Min(subs.Length, 4));
			float num = -0.55f;
			float num2 = -0.85f;
			float num3 = (float)Math.Sqrt(num * num + num2 * num2);
			float num4 = 1f;
			float num5 = 0f;
			float num6 = 0f;
			float num7 = 1f;
			float num8 = (float)Math.Sqrt(v.stretchX * v.stretchX + v.stretchY * v.stretchY);
			if (num8 > 0.0001f)
			{
				float num9 = v.stretchX / num8;
				float num10 = v.stretchY / num8;
				float num11 = 1f + 0.1f * Math.Min(num8, 1.2f);
				float num12 = 1f / (float)Math.Sqrt(num11);
				num4 = num12 + (num11 - num12) * num9 * num9;
				num5 = (num11 - num12) * num9 * num10;
				num6 = num5;
				num7 = num12 + (num11 - num12) * num10 * num10;
			}
			float num13 = ((l.profile > 0f) ? l.profile : 1f);
			float num14 = 1f + 0.025f * num13 * v.press;
			float num15 = 1f - 0.045f * num13 * v.press;
			float hw = subs[0].hw;
			float hh = subs[0].hh;
			float num16 = 10f;
			for (int i = 0; i < 12; i++)
			{
				float num17 = Math.Abs(num4 * num14) * hw + Math.Abs(num5 * num14) * hh;
				float num18 = Math.Abs(num6 * num15) * hw + Math.Abs(num7 * num15) * hh;
				if (num17 <= hw + num16 && num18 <= hh + num16)
				{
					break;
				}
				num4 = 1f + (num4 - 1f) * 0.7f;
				num5 *= 0.7f;
				num6 *= 0.7f;
				num7 = 1f + (num7 - 1f) * 0.7f;
				num14 = 1f + (num14 - 1f) * 0.7f;
				num15 = 1f + (num15 - 1f) * 0.7f;
				if (i == 11)
				{
					num4 = (num7 = 1f);
					num5 = (num6 = 0f);
					num14 = (num15 = 1f);
				}
			}
			float[] array = new float[24]
			{
				l.refract,
				l.bevel,
				l.disp,
				l.frost,
				l.tint,
				l.highlight,
				l.shadow,
				l.smoothK,
				num / num3,
				num2 / num3,
				l.rimSoft,
				v.lift,
				v.px,
				v.py,
				v.hover,
				v.press,
				num4 * num14,
				num5 * num14,
				num6 * num15,
				num7 * num15,
				subs[0].cx,
				subs[0].cy,
				v.time,
				l.profile
			};
			for (int j = 0; j < array.Length; j++)
			{
				WriteF(intPtr, 24 + 4 * j, array[j]);
			}
			for (int k = 0; k < 4; k++)
			{
				Shape shape = subs[Math.Min(k, subs.Length - 1)];
				int num19 = 120 + 32 * k;
				WriteF(intPtr, num19, shape.cx);
				WriteF(intPtr, num19 + 4, shape.cy);
				WriteF(intPtr, num19 + 8, shape.hw);
				WriteF(intPtr, num19 + 12, shape.hh);
				WriteF(intPtr, num19 + 16, shape.r);
				WriteF(intPtr, num19 + 20, Math.Max(0f, Math.Min(1f, l.fade)));
			}
			EndWrite(intPtr);
			return true;
		}
	}

	private unsafe static int CmpXchgAt(IntPtr p, int off, int value, int comparand)
	{
		return Interlocked.CompareExchange(ref *(int*)(p + off).ToPointer(), value, comparand);
	}

	private unsafe static int VolatileReadAt(IntPtr p, int off)
	{
		return Volatile.Read(ref *(int*)(p + off).ToPointer());
	}

	private unsafe static void BeginWrite(IntPtr p)
	{
		Interlocked.Increment(ref *(int*)p.ToPointer());
		Thread.MemoryBarrier();
	}

	private unsafe static void EndWrite(IntPtr p)
	{
		Thread.MemoryBarrier();
		Interlocked.Increment(ref *(int*)p.ToPointer());
	}

	private static void WriteF(IntPtr p, int off, float v)
	{
		Marshal.WriteInt32(p, off, BitConverter.ToInt32(BitConverter.GetBytes(v), 0));
	}

	private static bool ProcessAlive(int pid)
	{
		try
		{
			return !Process.GetProcessById(pid).HasExited;
		}
		catch
		{
			return false;
		}
	}
}
