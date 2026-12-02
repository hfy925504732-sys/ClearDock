using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class StartApps
{
	[ComImport]
	[Guid("00021401-0000-0000-C000-000000000046")]
	private class CShellLink
	{
	}

	[ComImport]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	[Guid("000214F9-0000-0000-C000-000000000046")]
	private interface IShellLinkW
	{
		void GetPath([Out][MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int cch, IntPtr pfd, uint flags);

		void GetIDList(out IntPtr ppidl);

		void SetIDList(IntPtr pidl);

		void GetDescription([Out][MarshalAs(UnmanagedType.LPWStr)] StringBuilder n, int cch);

		void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string n);

		void GetWorkingDirectory([Out][MarshalAs(UnmanagedType.LPWStr)] StringBuilder d, int cch);

		void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string d);

		void GetArguments([Out][MarshalAs(UnmanagedType.LPWStr)] StringBuilder a, int cch);

		void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string a);

		void GetHotkey(out short k);

		void SetHotkey(short k);

		void GetShowCmd(out int c);

		void SetShowCmd(int c);

		void GetIconLocation([Out][MarshalAs(UnmanagedType.LPWStr)] StringBuilder p, int cch, out int idx);

		void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string p, int idx);

		void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string p, uint r);

		void Resolve(IntPtr hwnd, uint flags);

		void SetPath([MarshalAs(UnmanagedType.LPWStr)] string f);
	}

	[ComImport]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	[Guid("0000010b-0000-0000-C000-000000000046")]
	private interface IPersistFile
	{
		void GetClassID(out Guid c);

		[PreserveSig]
		int IsDirty();

		void Load([MarshalAs(UnmanagedType.LPWStr)] string f, uint mode);

		void Save([MarshalAs(UnmanagedType.LPWStr)] string f, bool remember);

		void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string f);

		void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string f);
	}

	public static readonly Dictionary<string, string> iconErr = new Dictionary<string, string>();

	public static string Resolve(string lnk, out string iconLoc)
	{
		iconLoc = "";
		object obj = null;
		try
		{
			obj = new CShellLink();
			((IPersistFile)obj).Load(lnk, 0u);
			IShellLinkW shellLinkW = (IShellLinkW)obj;
			StringBuilder stringBuilder = new StringBuilder(1024);
			shellLinkW.GetPath(stringBuilder, stringBuilder.Capacity, IntPtr.Zero, 0u);
			StringBuilder stringBuilder2 = new StringBuilder(1024);
			int idx;
			shellLinkW.GetIconLocation(stringBuilder2, stringBuilder2.Capacity, out idx);
			if (stringBuilder2.Length > 0)
			{
				iconLoc = Environment.ExpandEnvironmentVariables(stringBuilder2.ToString()) + "," + idx;
			}
			return Environment.ExpandEnvironmentVariables(stringBuilder.ToString());
		}
		catch
		{
			return "";
		}
		finally
		{
			if (obj != null)
			{
				try
				{
					Marshal.ReleaseComObject(obj);
				}
				catch
				{
				}
			}
		}
	}

	private static string SafeName(string n)
	{
		char[] invalidFileNameChars = Path.GetInvalidFileNameChars();
		foreach (char oldChar in invalidFileNameChars)
		{
			n = n.Replace(oldChar, '_');
		}
		return n;
	}

	public static object Scan(string iconDir)
	{
		object r = null;
		Exception err = null;
		Thread thread = new Thread(() =>
		{
			try
			{
				r = ScanImpl(iconDir);
			}
			catch (Exception ex)
			{
				err = ex;
			}
		});
		thread.IsBackground = true;
		thread.Name = "startapps-sta";
		thread.SetApartmentState(ApartmentState.STA);
		thread.Start();
		thread.Join(90000);
		if (err != null)
		{
			Console.Error.WriteLine("[icons] scan failed: " + err.Message);
		}
		return r ?? new List<Dictionary<string, object>>();
	}

	private static object ScanImpl(string iconDir)
	{
		iconErr.Clear();
		List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
		HashSet<string> hashSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		string text = (string.IsNullOrEmpty(iconDir) ? null : Path.Combine(iconDir, "hi44"));
		try
		{
			if (text != null)
			{
				Directory.CreateDirectory(text);
			}
		}
		catch
		{
			text = null;
		}
		string[] array = new string[2]
		{
			Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Microsoft\\Windows\\Start Menu\\Programs"),
			Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Microsoft\\Windows\\Start Menu\\Programs")
		};
		List<Tuple<string, int>> list2 = new List<Tuple<string, int>>();
		string[] array2 = array;
		foreach (string path in array2)
		{
			if (!Directory.Exists(path))
			{
				continue;
			}
			IEnumerable<string> enumerable;
			try
			{
				enumerable = Directory.EnumerateFiles(path, "*.lnk", SearchOption.AllDirectories).ToList();
			}
			catch
			{
				continue;
			}
			foreach (string item2 in enumerable)
			{
				list2.Add(Tuple.Create(item2, item2.Split('\\').Length));
			}
		}
		foreach (Tuple<string, int> item3 in list2.OrderBy((Tuple<string, int> t) => t.Item2).ThenBy((Tuple<string, int> t) => Path.GetFileNameWithoutExtension(t.Item1), StringComparer.CurrentCultureIgnoreCase))
		{
			string item = item3.Item1;
			string fileNameWithoutExtension = Path.GetFileNameWithoutExtension(item);
			if (string.IsNullOrWhiteSpace(fileNameWithoutExtension) || hashSet.Contains(fileNameWithoutExtension))
			{
				continue;
			}
			string iconLoc;
			string text2 = Resolve(item, out iconLoc);
			bool flag = text2.IndexOf("AppLinks", StringComparison.OrdinalIgnoreCase) >= 0;
			if (text2.Length > 0 && !flag && !File.Exists(text2) && !Directory.Exists(text2))
			{
				continue;
			}
			hashSet.Add(fileNameWithoutExtension);
			if (text2.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
			{
				Apps.AddHint(text2);
				if (iconLoc.Length > 0)
				{
					lock (Apps.LnkIcon)
					{
						Apps.LnkIcon[text2] = iconLoc;
					}
				}
			}
			string text3 = null;
			if (text != null)
			{
				text3 = Path.Combine(text, SafeName(fileNameWithoutExtension) + ".png");
				if (!File.Exists(text3))
				{
					string text4 = "";
					string text5 = "";
					if (iconLoc.Length > 0)
					{
						int num = iconLoc.LastIndexOf(',');
						int result = 0;
						string text6 = iconLoc;
						if (num > 0 && int.TryParse(iconLoc.Substring(num + 1), out result))
						{
							text6 = iconLoc.Substring(0, num);
						}
						text4 = Apps.ExeIconPng(text6.Trim('"'), result);
						if (text4.Length == 0)
						{
							text5 = text5 + "iconLoc[" + iconLoc + "]: " + IconX.LastErr;
						}
					}
					if (text4.Length == 0 && text2.Length > 0 && !flag)
					{
						text4 = Apps.ExeIconPng(text2, 0);
						if (text4.Length == 0)
						{
							text5 = text5 + " target: " + IconX.LastErr;
						}
					}
					if (text4.Length == 0)
					{
						text4 = Apps.ExeIconPng(item, 0);
						if (text4.Length == 0)
						{
							text5 = text5 + " lnk: " + IconX.LastErr;
						}
					}
					if (text4.Length == 0)
					{
						iconErr[fileNameWithoutExtension] = text5.Trim();
					}
					if (text4.Length > 0)
					{
						try
						{
							File.WriteAllBytes(text3, Convert.FromBase64String(text4.Substring(text4.IndexOf(',') + 1)));
						}
						catch
						{
							text3 = null;
						}
					}
					else
					{
						text3 = null;
					}
				}
			}
			list.Add(new Dictionary<string, object>
			{
				{ "name", fileNameWithoutExtension },
				{ "path", item },
				{ "target", text2 },
				{ "icon", text3 },
				{ "depth", item3.Item2 },
				{
					"proc",
					(text2.Length > 0 && !flag) ? Apps.Stem(text2) : ""
				}
			});
		}
		int num2 = 0;
		foreach (Dictionary<string, object> item4 in list)
		{
			if (item4["icon"] != null)
			{
				num2++;
			}
		}
		Console.Error.WriteLine("[icons] start menu: " + list.Count + " apps, " + num2 + " icons, " + iconErr.Count + " failed");
		int num3 = 0;
		foreach (KeyValuePair<string, string> item5 in iconErr)
		{
			if (num3++ >= 40)
			{
				break;
			}
			Console.Error.WriteLine("[icons] FAIL " + item5.Key + " — " + item5.Value);
		}
		Console.Error.Flush();
		return list;
	}
}
