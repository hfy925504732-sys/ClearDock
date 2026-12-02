using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

internal static class Folders
{
	private static readonly Dictionary<long, string> PathOf = new Dictionary<long, string>();

	private static readonly Dictionary<long, string> PathTitle = new Dictionary<long, string>();

	private static int resolving = 0;

	private static int lastResolve = 0;

	public static string LastReason = "";

	private static readonly Dictionary<long, int> sentHash = new Dictionary<long, int>();

	private static readonly Dictionary<long, int> snappedAt = new Dictionary<long, int>();

	private static IntPtr prevFg = IntPtr.Zero;

	[DllImport("user32.dll")]
	private static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);

	public static List<Dictionary<string, object>> List()
	{
		List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
		bool need = false;
		N.EnumWindows((IntPtr h, IntPtr l) =>
		{
			try
			{
				string text = N.Class(h);
				if (text != "CabinetWClass" && text != "ExploreWClass")
				{
					return true;
				}
				bool flag = N.IsIconic(h);
				if (!N.IsWindowVisible(h))
				{
					return true;
				}
				if (N.Cloaked(h) && !flag)
				{
					return true;
				}
				string text2 = N.Text(h);
				long num = h.ToInt64();
				string value = "";
				string value2;
				lock (PathOf)
				{
					PathOf.TryGetValue(num, out value);
					PathTitle.TryGetValue(num, out value2);
				}
				if (value == null || value2 != text2)
				{
					need = true;
				}
				list.Add(new Dictionary<string, object>
				{
					{ "h", num },
					{ "title", text2 },
					{ "min", flag },
					{
						"path",
						value ?? ""
					}
				});
			}
			catch
			{
			}
			return true;
		}, IntPtr.Zero);
		if (need)
		{
			ResolveAsync();
		}
		return list;
	}

	private static object Get(object o, string n)
	{
		if (o != null)
		{
			return o.GetType().InvokeMember(n, BindingFlags.GetProperty, null, o, null);
		}
		return null;
	}

	private static object Call(object o, string n, params object[] a)
	{
		if (o != null)
		{
			return o.GetType().InvokeMember(n, BindingFlags.InvokeMethod, null, o, a);
		}
		return null;
	}

	private static void ResolveAsync()
	{
		if ((Environment.TickCount - lastResolve < 3000 && lastResolve != 0) || Interlocked.Exchange(ref resolving, 1) == 1)
		{
			return;
		}
		lastResolve = Environment.TickCount;
		Thread thread = new Thread(() =>
		{
			try
			{
				Dictionary<long, string> dictionary = new Dictionary<long, string>();
				object o = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
				object o2 = Call(o, "Windows");
				int num = Convert.ToInt32(Get(o2, "Count"));
				for (int i = 0; i < num; i++)
				{
					try
					{
						object obj = Call(o2, "Item", i);
						if (obj != null)
						{
							long num2 = Convert.ToInt64(Get(obj, "HWND"));
							object o3 = Get(Get(Get(obj, "Document"), "Folder"), "Self");
							string value = Convert.ToString(Get(o3, "Path"));
							string text = Convert.ToString(Get(o3, "Name"));
							string text2 = N.Text(new IntPtr(num2));
							if (!dictionary.ContainsKey(num2) || (text.Length > 0 && text2.StartsWith(text, StringComparison.OrdinalIgnoreCase)))
							{
								dictionary[num2] = value;
							}
							Marshal.ReleaseComObject(obj);
						}
					}
					catch
					{
					}
				}
				Marshal.ReleaseComObject(o2);
				Marshal.ReleaseComObject(o);
				lock (PathOf)
				{
					foreach (KeyValuePair<long, string> item in dictionary)
					{
						PathOf[item.Key] = item.Value;
						PathTitle[item.Key] = N.Text(new IntPtr(item.Key));
					}
					foreach (long item2 in PathOf.Keys.ToList())
					{
						if (!N.IsWindow(new IntPtr(item2)))
						{
							PathOf.Remove(item2);
							PathTitle.Remove(item2);
						}
					}
				}
			}
			catch (Exception ex)
			{
				Console.Error.WriteLine("[folders] path resolve: " + ex.Message);
			}
			finally
			{
				Interlocked.Exchange(ref resolving, 0);
			}
		});
		thread.IsBackground = true;
		thread.SetApartmentState(ApartmentState.STA);
		thread.Start();
	}

	public static Dictionary<string, object> Snap(long[] hs, int width)
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object>();
		Dictionary<string, object> dictionary2 = new Dictionary<string, object>();
		for (int i = 0; i < hs.Length; i++)
		{
			long value = hs[i];
			string why;
			dictionary[value.ToString()] = SnapOne(new IntPtr(value), width, out why);
			if (why != "")
			{
				dictionary2[value.ToString()] = why;
			}
		}
		dictionary["_why"] = dictionary2;
		return dictionary;
	}

	private static bool Blank(Bitmap b)
	{
		int num = 999;
		int num2 = -1;
		for (int i = 1; i < 12; i++)
		{
			for (int j = 1; j < 12; j++)
			{
				Color pixel = b.GetPixel(b.Width * i / 12, b.Height * j / 12);
				int num3 = (pixel.R * 3 + pixel.G * 6 + pixel.B) / 10;
				if (num3 < num)
				{
					num = num3;
				}
				if (num3 > num2)
				{
					num2 = num3;
				}
			}
		}
		return num2 - num < 6;
	}

	public static string SnapOne(IntPtr h, int width, out string why)
	{
		why = "";
		try
		{
			if (!N.IsWindow(h))
			{
				why = "gone";
				return "";
			}
			if (N.IsIconic(h))
			{
				why = "minimized";
				return "";
			}
			if (N.Cloaked(h))
			{
				why = "cloaked";
				return "";
			}
			width = Math.Max(160, Math.Min(2560, width));
			for (int i = 0; i < 2; i++)
			{
				N.RECT r;
				N.GetWindowRect(h, out r);
				N.RECT r2;
				if (N.DwmGetWindowAttribute(h, 9, out r2, Marshal.SizeOf(typeof(N.RECT))) != 0)
				{
					r2 = r;
				}
				if (r.W < 40 || r.H < 40 || r.W > 16000 || r.H > 16000)
				{
					why = "size " + r.W + "x" + r.H;
					return "";
				}
				using (Bitmap image = new Bitmap(r.W, r.H, PixelFormat.Format32bppArgb))
				{
					bool flag;
					using (Graphics graphics = Graphics.FromImage(image))
					{
						IntPtr hdc = graphics.GetHdc();
						flag = PrintWindow(h, hdc, 2u);
						graphics.ReleaseHdc(hdc);
					}
					if (!flag)
					{
						why = "printwindow-failed";
						Thread.Sleep(120);
						continue;
					}
					Rectangle srcRect = new Rectangle(Math.Max(0, r2.L - r.L), Math.Max(0, r2.T - r.T), Math.Min(r2.W, r.W), Math.Min(r2.H, r.H));
					if (srcRect.Width < 40 || srcRect.Height < 40)
					{
						srcRect = new Rectangle(0, 0, r.W, r.H);
					}
					int num = Math.Min(width, srcRect.Width);
					int height = Math.Max(1, srcRect.Height * num / srcRect.Width);
					using (Bitmap bitmap = new Bitmap(num, height, PixelFormat.Format24bppRgb))
					{
						using (Graphics graphics2 = Graphics.FromImage(bitmap))
						{
							graphics2.InterpolationMode = InterpolationMode.HighQualityBicubic;
							graphics2.DrawImage(image, new Rectangle(0, 0, num, height), srcRect, GraphicsUnit.Pixel);
						}
						if (Blank(bitmap))
						{
							why = "blank";
							Thread.Sleep(120);
							continue;
						}
						using (MemoryStream memoryStream = new MemoryStream())
						{
							ImageCodecInfo encoder = ImageCodecInfo.GetImageEncoders().First((ImageCodecInfo e) => e.MimeType == "image/jpeg");
							EncoderParameters encoderParameters = new EncoderParameters(1);
							encoderParameters.Param[0] = new EncoderParameter(Encoder.Quality, 88L);
							bitmap.Save(memoryStream, encoder, encoderParameters);
							why = ((i > 0) ? "ok-after-retry" : "");
							return "data:image/jpeg;base64," + Convert.ToBase64String(memoryStream.ToArray());
						}
					}
				}
			}
		}
		catch (Exception ex)
		{
			why = "error " + ex.Message;
		}
		return "";
	}

	public static void Tick(IntPtr fg, List<Dictionary<string, object>> list, Action<long, string> send)
	{
		List<IntPtr> list2 = new List<IntPtr>();
		bool num = list != null && list.Any((Dictionary<string, object> f) => (long)f["h"] == fg.ToInt64());
		if (prevFg != fg)
		{
			if (prevFg != IntPtr.Zero && list != null && list.Any((Dictionary<string, object> f) => (long)f["h"] == prevFg.ToInt64()))
			{
				list2.Add(prevFg);
			}
			prevFg = fg;
		}
		int tickCount = Environment.TickCount;
		int value;
		if (num && (!snappedAt.TryGetValue(fg.ToInt64(), out value) || tickCount - value > 2000))
		{
			list2.Add(fg);
		}
		if (list != null)
		{
			foreach (Dictionary<string, object> item in list)
			{
				long num2 = (long)item["h"];
				if (!snappedAt.ContainsKey(num2) && !(bool)item["min"])
				{
					list2.Add(new IntPtr(num2));
				}
			}
		}
		foreach (IntPtr item2 in list2.Distinct())
		{
			string why;
			string text = SnapOne(item2, 560, out why);
			snappedAt[item2.ToInt64()] = tickCount;
			if (!(text == ""))
			{
				int hashCode = text.GetHashCode();
				int value2;
				if (!sentHash.TryGetValue(item2.ToInt64(), out value2) || value2 != hashCode)
				{
					sentHash[item2.ToInt64()] = hashCode;
					send(item2.ToInt64(), text);
				}
			}
		}
		if (list == null)
		{
			return;
		}
		foreach (long k in snappedAt.Keys.ToList())
		{
			if (!list.Any((Dictionary<string, object> f) => (long)f["h"] == k))
			{
				snappedAt.Remove(k);
				sentHash.Remove(k);
			}
		}
	}
}
