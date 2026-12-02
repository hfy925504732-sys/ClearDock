using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class SysState
{
	private struct POWERBROADCAST_SETTING
	{
		public Guid PowerSetting;

		public int DataLength;

		public int Data;
	}

	private class Win : NativeWindow
	{
		public Win()
		{
			CreateHandle(new CreateParams
			{
				Caption = "ClearDock SysState"
			});
		}

		protected override void WndProc(ref Message m)
		{
			if (m.Msg == 536 && (int)m.WParam == 32787 && m.LParam != IntPtr.Zero)
			{
				POWERBROADCAST_SETTING pOWERBROADCAST_SETTING = (POWERBROADCAST_SETTING)Marshal.PtrToStructure(m.LParam, typeof(POWERBROADCAST_SETTING));
				if (pOWERBROADCAST_SETTING.PowerSetting == GUID_CONSOLE_DISPLAY_STATE)
				{
					bool flag = Display == -1;
					int display = Display;
					Display = pOWERBROADCAST_SETTING.Data;
					if (flag)
					{
						try
						{
							Console.Error.WriteLine("[sys] display initially " + pOWERBROADCAST_SETTING.Data);
						}
						catch
						{
						}
					}
					else if (display != pOWERBROADCAST_SETTING.Data)
					{
						string text;
						if (pOWERBROADCAST_SETTING.Data != 0)
						{
							text = ((pOWERBROADCAST_SETTING.Data == 1) ? "on" : "dimmed");
						}
						else
						{
							text = "off";
						}
						Mark("display " + text);
					}
				}
			}
			else if (m.Msg == 689)
			{
				int num = (int)m.WParam;
				switch (num)
				{
				case 7:
					Locked = true;
					Mark("session locked");
					break;
				case 8:
					Locked = false;
					Mark("session unlocked");
					break;
				case 2:
				case 4:
					Remote = true;
					Mark((num == 2) ? "console disconnected" : "remote disconnected");
					break;
				case 1:
				case 3:
					Remote = false;
					Mark((num == 1) ? "console connected" : "remote connected");
					break;
				}
			}
			else if (m.Msg == 536 && ((int)m.WParam == 4 || (int)m.WParam == 7 || (int)m.WParam == 18))
			{
				Mark(((int)m.WParam == 4) ? "suspend" : "resume");
			}
			base.WndProc(ref m);
		}
	}

	private static Guid GUID_CONSOLE_DISPLAY_STATE = new Guid("6FE69556-704A-47A0-8F24-C28D936FDA47");

	public static volatile int Display = -1;

	public static volatile bool Locked;

	public static volatile bool Remote;

	private static long changedAt = Environment.TickCount;

	private static int changes;

	private static Win win;

	private static string last = "";

	[DllImport("user32.dll")]
	private static extern IntPtr RegisterPowerSettingNotification(IntPtr h, ref Guid g, int flags);

	[DllImport("wtsapi32.dll")]
	private static extern bool WTSRegisterSessionNotification(IntPtr h, int flags);

	private static void Mark(string what)
	{
		changedAt = Environment.TickCount;
		changes++;
		last = what;
		try
		{
			Console.Error.WriteLine("[sys] " + what);
		}
		catch
		{
		}
	}

	public static void Start()
	{
		if (win == null)
		{
			win = new Win();
			RegisterPowerSettingNotification(win.Handle, ref GUID_CONSOLE_DISPLAY_STATE, 0);
			WTSRegisterSessionNotification(win.Handle, 0);
		}
	}

	public static Dictionary<string, object> Snapshot()
	{
		bool flag = Display != 0 && !Locked && !Remote;
		return new Dictionary<string, object>
		{
			{ "display", Display },
			{ "locked", Locked },
			{ "disconnected", Remote },
			{ "composing", flag },
			{
				"sinceChangeMs",
				Environment.TickCount - changedAt
			},
			{ "changes", changes },
			{ "last", last }
		};
	}
}
