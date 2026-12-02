using System;
using System.Collections.Generic;
using System.Management;
using System.Runtime.InteropServices;

internal static class AiOps
{
	[StructLayout(LayoutKind.Sequential, Pack = 4)]
	private struct SHQUERYRBINFO
	{
		public int cbSize;

		public long i64Size;

		public long i64NumItems;
	}

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	private static extern int SHQueryRecycleBin(string root, ref SHQUERYRBINFO info);

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	private static extern int SHEmptyRecycleBin(IntPtr hwnd, string root, uint flags);

	[DllImport("user32.dll")]
	private static extern bool ShowWindowAsync(IntPtr h, int cmd);

	[DllImport("user32.dll")]
	private static extern bool IsWindow(IntPtr h);

	public static Dictionary<string, object> RecycleInfo()
	{
		SHQUERYRBINFO info = new SHQUERYRBINFO
		{
			cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO))
		};
		int num = SHQueryRecycleBin(null, ref info);
		return new Dictionary<string, object>
		{
			{
				"ok",
				num == 0
			},
			{ "hr", num },
			{ "items", info.i64NumItems },
			{ "size", info.i64Size }
		};
	}

	public static Dictionary<string, object> RecycleEmpty()
	{
		Dictionary<string, object> dictionary = RecycleInfo();
		if (Convert.ToInt64(dictionary["items"]) == 0L)
		{
			return new Dictionary<string, object>
			{
				{ "ok", true },
				{ "empty", true },
				{ "items", 0L },
				{ "size", 0L }
			};
		}
		int num = SHEmptyRecycleBin(IntPtr.Zero, null, 3u);
		Dictionary<string, object> dictionary2 = RecycleInfo();
		return new Dictionary<string, object>
		{
			{
				"ok",
				num == 0 || Convert.ToInt64(dictionary2["items"]) == 0
			},
			{ "hr", num },
			{
				"items",
				dictionary["items"]
			},
			{
				"size",
				dictionary["size"]
			},
			{
				"left",
				dictionary2["items"]
			}
		};
	}

	public static Dictionary<string, object> Show(long[] hwnds, string cmd)
	{
		int cmd2;
		if (cmd == "maximize")
		{
			cmd2 = 3;
		}
		else
		{
			cmd2 = ((cmd == "minimize") ? 6 : 9);
		}
		int num = 0;
		foreach (long value in hwnds)
		{
			IntPtr h = new IntPtr(value);
			if (IsWindow(h) && ShowWindowAsync(h, cmd2))
			{
				num++;
			}
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				num > 0
			},
			{ "n", num }
		};
	}

	public static Dictionary<string, object> Brightness(object set)
	{
		try
		{
			int num = -1;
			using (ManagementObjectSearcher managementObjectSearcher = new ManagementObjectSearcher("root\\WMI", "SELECT CurrentBrightness FROM WmiMonitorBrightness"))
			{
				using (ManagementObjectCollection.ManagementObjectEnumerator managementObjectEnumerator = managementObjectSearcher.Get().GetEnumerator())
				{
					if (managementObjectEnumerator.MoveNext())
					{
						num = Convert.ToInt32(((ManagementObject)managementObjectEnumerator.Current)["CurrentBrightness"]);
					}
				}
			}
			if (num < 0)
			{
				return new Dictionary<string, object>
				{
					{ "ok", false },
					{ "reason", "unsupported" }
				};
			}
			if (set == null)
			{
				return new Dictionary<string, object>
				{
					{ "ok", true },
					{ "v", num }
				};
			}
			int num2 = Math.Max(0, Math.Min(100, Convert.ToInt32(set)));
			using (ManagementObjectSearcher managementObjectSearcher2 = new ManagementObjectSearcher("root\\WMI", "SELECT * FROM WmiMonitorBrightnessMethods"))
			{
				using (ManagementObjectCollection.ManagementObjectEnumerator managementObjectEnumerator = managementObjectSearcher2.Get().GetEnumerator())
				{
					if (managementObjectEnumerator.MoveNext())
					{
						((ManagementObject)managementObjectEnumerator.Current).InvokeMethod("WmiSetBrightness", new object[2]
						{
							1u,
							(byte)num2
						});
					}
				}
			}
			return new Dictionary<string, object>
			{
				{ "ok", true },
				{ "v", num2 }
			};
		}
		catch (Exception ex)
		{
			return new Dictionary<string, object>
			{
				{ "ok", false },
				{ "reason", "unsupported" },
				{ "err", ex.Message }
			};
		}
	}
}
