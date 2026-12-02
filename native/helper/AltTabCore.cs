using System.Collections.Generic;

public sealed class AltTabCore
{
	public enum St
	{
		Idle,
		Active,
		Closed,
		Passthrough
	}

	public struct Out
	{
		public bool Swallow;

		public string Ev;

		public int Dir;

		public bool MaskAltUp;

		public bool InjectTab;

		public bool InjectShift;
	}

	public struct Win32Info
	{
		public long H;

		public bool Listable;

		public string Exe;

		public bool Own;
	}

	public const uint AckMs = 150u;

	public const uint FallbackRestMs = 3000u;

	public const uint VK_TAB = 9u;

	public const uint VK_RETURN = 13u;

	public const uint VK_ESCAPE = 27u;

	public const uint VK_LEFT = 37u;

	public const uint VK_UP = 38u;

	public const uint VK_RIGHT = 39u;

	public const uint VK_DOWN = 40u;

	public St State;

	public bool Enabled = true;

	public int Seq;

	public bool AwaitAck;

	public uint OpenAt;

	public uint FallbackAt;

	public bool HadFallback;

	public bool Alt;

	public bool Shift;

	public bool Ctrl;

	public bool Win;

	private readonly HashSet<uint> eaten = new HashSet<uint>();

	public int Count;

	public int Sel;

	private static bool IsAlt(uint vk)
	{
		if (vk != 164 && vk != 165)
		{
			return vk == 18;
		}
		return true;
	}

	private static bool IsShift(uint vk)
	{
		if (vk != 160 && vk != 161)
		{
			return vk == 16;
		}
		return true;
	}

	private static bool IsCtrl(uint vk)
	{
		if (vk != 162 && vk != 163)
		{
			return vk == 17;
		}
		return true;
	}

	private static bool IsWin(uint vk)
	{
		if (vk != 91)
		{
			return vk == 92;
		}
		return true;
	}

	public void SetList(int count)
	{
		Count = count;
		Sel = ((count > 1) ? 1 : 0);
	}

	public void Step(int d)
	{
		if (Count > 0)
		{
			Sel = ((Sel + d) % Count + Count) % Count;
		}
	}

	public Out Key(uint vk, bool down, uint time, bool blocked)
	{
		Out result = default(Out);
		if (IsAlt(vk))
		{
			Alt = down;
		}
		else if (IsShift(vk))
		{
			Shift = down;
		}
		else if (IsCtrl(vk))
		{
			Ctrl = down;
		}
		else if (IsWin(vk))
		{
			Win = down;
		}
		if (!down && eaten.Remove(vk))
		{
			result.Swallow = true;
			return result;
		}
		if (IsAlt(vk) && !down)
		{
			St state = State;
			State = St.Idle;
			AwaitAck = false;
			switch (state)
			{
			case St.Active:
				result.Ev = "commit";
				result.Swallow = true;
				result.MaskAltUp = true;
				break;
			case St.Closed:
				result.Swallow = true;
				result.MaskAltUp = true;
				break;
			}
			return result;
		}
		if (!down)
		{
			return result;
		}
		if (State == St.Passthrough)
		{
			return result;
		}
		if (State == St.Active)
		{
			int num = 0;
			switch (vk)
			{
			case 9u:
				num = ((!Shift) ? 1 : (-1));
				break;
			case 37u:
			case 38u:
				num = -1;
				break;
			case 39u:
			case 40u:
				num = 1;
				break;
			}
			if (num != 0)
			{
				Step(num);
				result.Ev = "step";
				result.Dir = num;
				result.Swallow = true;
				eaten.Add(vk);
				return result;
			}
			switch (vk)
			{
			case 27u:
				State = St.Closed;
				AwaitAck = false;
				result.Ev = "cancel";
				result.Swallow = true;
				eaten.Add(vk);
				return result;
			case 13u:
				State = St.Closed;
				AwaitAck = false;
				result.Ev = "commit";
				result.Swallow = true;
				eaten.Add(vk);
				return result;
			default:
				return result;
			}
		}
		if (vk == 9 && Alt && !Ctrl && !Win)
		{
			if (!Enabled | blocked)
			{
				return result;
			}
			if (HadFallback && time - FallbackAt < 3000)
			{
				State = St.Passthrough;
				return result;
			}
			HadFallback = false;
			State = St.Active;
			Seq++;
			AwaitAck = true;
			OpenAt = time;
			result.Ev = "open";
			result.Dir = ((!Shift) ? 1 : (-1));
			result.Swallow = true;
			eaten.Add(vk);
			return result;
		}
		return result;
	}

	public void Ack(int seq)
	{
		if (seq == Seq)
		{
			AwaitAck = false;
		}
	}

	public void ClosedByDock()
	{
		if (State == St.Active)
		{
			State = St.Closed;
		}
	}

	public void SetEnabled(bool on)
	{
		Enabled = on;
		if (!on && State == St.Active)
		{
			State = St.Passthrough;
			AwaitAck = false;
		}
	}

	public Out Tick(uint time)
	{
		Out result = default(Out);
		if (State == St.Active && AwaitAck && time - OpenAt >= 150)
		{
			State = St.Passthrough;
			AwaitAck = false;
			HadFallback = true;
			FallbackAt = time;
			result.Ev = "fallback";
			result.InjectTab = Alt;
			result.InjectShift = Shift;
		}
		return result;
	}

	public static List<long> Mru(IList<Win32Info> zorder, long foreground)
	{
		List<long> list = new List<long>();
		HashSet<long> hashSet = new HashSet<long>();
		foreach (Win32Info item in zorder)
		{
			if (item.H == foreground && !hashSet.Contains(item.H) && item.Listable && !item.Own && !string.IsNullOrEmpty(item.Exe))
			{
				list.Add(item.H);
				hashSet.Add(item.H);
			}
		}
		foreach (Win32Info item2 in zorder)
		{
			if (item2.Listable && !item2.Own && !string.IsNullOrEmpty(item2.Exe) && !hashSet.Contains(item2.H))
			{
				hashSet.Add(item2.H);
				list.Add(item2.H);
			}
		}
		return list;
	}
}
