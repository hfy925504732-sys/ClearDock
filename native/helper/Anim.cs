using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32;

internal static class Anim
{
	private struct ANIMATIONINFO
	{
		public uint cbSize;

		public int iMinAnimate;
	}

	private const uint SPI_GETANIMATION = 72u;

	private const uint SPI_SETANIMATION = 73u;

	private const uint SPIF_SENDCHANGE = 2u;

	public static volatile int RestoreTo = -1;

	[DllImport("user32.dll", EntryPoint = "SystemParametersInfoW", SetLastError = true)]
	private static extern bool SPI(uint action, uint param, ref ANIMATIONINFO info, uint winIni);

	public static int GetMin()
	{
		ANIMATIONINFO info = new ANIMATIONINFO
		{
			cbSize = (uint)Marshal.SizeOf(typeof(ANIMATIONINFO))
		};
		if (!SPI(72u, info.cbSize, ref info, 0u))
		{
			return -1;
		}
		return (info.iMinAnimate != 0) ? 1 : 0;
	}

	public static bool SetMin(int v)
	{
		ANIMATIONINFO info = new ANIMATIONINFO
		{
			cbSize = (uint)Marshal.SizeOf(typeof(ANIMATIONINFO)),
			iMinAnimate = ((v != 0) ? 1 : 0)
		};
		return SPI(73u, info.cbSize, ref info, 2u);
	}

	public static int SavedMin()
	{
		try
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Control Panel\\Desktop\\WindowMetrics"))
			{
				string text = ((registryKey == null) ? null : Convert.ToString(registryKey.GetValue("MinAnimate")));
				if (text == "0")
				{
					return 0;
				}
				if (text == "1")
				{
					return 1;
				}
			}
		}
		catch
		{
		}
		return -1;
	}

	public static Dictionary<string, object> State()
	{
		return new Dictionary<string, object>
		{
			{
				"min",
				GetMin()
			},
			{
				"saved",
				SavedMin()
			},
			{ "restoreTo", RestoreTo }
		};
	}

	public static Dictionary<string, object> Set(object min, object restoreTo)
	{
		int min2 = Convert.ToInt32(min);
		if (restoreTo != null)
		{
			RestoreTo = Convert.ToInt32(restoreTo);
		}
		bool flag = SetMin(min2);
		Dictionary<string, object> dictionary = State();
		dictionary["ok"] = flag;
		return dictionary;
	}

	public static void RestoreOnExit()
	{
		int restoreTo = RestoreTo;
		if (restoreTo >= 0)
		{
			SetMin(restoreTo);
			RestoreTo = -1;
		}
	}

	public static Dictionary<string, object> Wallpaper()
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object>();
		try
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Control Panel\\Desktop"))
			{
				if (registryKey != null)
				{
					dictionary["path"] = Convert.ToString(registryKey.GetValue("WallPaper") ?? "");
					dictionary["style"] = Convert.ToString(registryKey.GetValue("WallpaperStyle") ?? "");
					dictionary["tile"] = Convert.ToString(registryKey.GetValue("TileWallpaper") ?? "");
				}
			}
			using (RegistryKey registryKey2 = Registry.CurrentUser.OpenSubKey("Control Panel\\Colors"))
			{
				if (registryKey2 != null)
				{
					dictionary["bg"] = Convert.ToString(registryKey2.GetValue("Background") ?? "");
				}
			}
		}
		catch (Exception ex)
		{
			dictionary["error"] = ex.Message;
		}
		return dictionary;
	}
}
