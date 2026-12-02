using System;
using System.Runtime.InteropServices;
using Microsoft.Win32;

internal static class DeskIcons
{
	private const string Key = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\HideDesktopIcons\\{645FF040-5081-101B-9F08-00AA002F95A2}";

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	private static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);

	private static void Refresh()
	{
		IntPtr r;
		SendMessageTimeout(new IntPtr(65535), 26u, IntPtr.Zero, "Shell_Icons", 2u, 1500u, out r);
	}

	public static object Run(string action)
	{
		switch (action)
		{
		case "get":
		{
			using (RegistryKey registryKey2 = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\HideDesktopIcons\\{645FF040-5081-101B-9F08-00AA002F95A2}"))
			{
				object obj = ((registryKey2 == null) ? null : registryKey2.GetValue("ShowDesktopIcons"));
				return (obj == null) ? 1 : Convert.ToInt32(obj);
			}
		}
		case "hide":
		{
			using (RegistryKey registryKey3 = Registry.CurrentUser.CreateSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\HideDesktopIcons\\{645FF040-5081-101B-9F08-00AA002F95A2}"))
			{
				registryKey3.SetValue("ShowDesktopIcons", 0, RegistryValueKind.DWord);
			}
			Refresh();
			return true;
		}
		case "show":
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\HideDesktopIcons\\{645FF040-5081-101B-9F08-00AA002F95A2}", true))
			{
				if (registryKey != null)
				{
					registryKey.DeleteValue("ShowDesktopIcons", false);
				}
			}
			Refresh();
			return true;
		}
		case "refresh":
			Refresh();
			return true;
		default:
			return false;
		}
	}
}
