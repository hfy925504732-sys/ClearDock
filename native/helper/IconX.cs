using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

internal static class IconX
{
	private struct BITMAP
	{
		public int type;

		public int width;

		public int height;

		public int widthBytes;

		public ushort planes;

		public ushort bitsPixel;

		public IntPtr bits;
	}

	private struct BITMAPINFOHEADER
	{
		public int size;

		public int width;

		public int height;

		public short planes;

		public short bitCount;

		public int compression;

		public int sizeImage;

		public int xppm;

		public int yppm;

		public int clrUsed;

		public int clrImportant;
	}

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	private struct SHFILEINFO
	{
		public IntPtr hIcon;

		public int iIcon;

		public uint attr;

		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
		public string name;

		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)]
		public string type;
	}

	private struct SIZE
	{
		public int cx;

		public int cy;
	}

	[ComImport]
	[Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface IShellItemImageFactory
	{
		[PreserveSig]
		int GetImage(SIZE size, int flags, out IntPtr hbmp);
	}

	public static string LastErr = "";

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	private static extern int SHDefExtractIcon(string file, int idx, uint flags, out IntPtr large, out IntPtr small, uint size);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	private static extern uint PrivateExtractIcons(string file, int idx, int cx, int cy, IntPtr[] icons, int[] ids, uint n, uint flags);

	[DllImport("user32.dll")]
	private static extern bool DestroyIcon(IntPtr h);

	[DllImport("gdi32.dll")]
	private static extern bool DeleteObject(IntPtr o);

	[DllImport("gdi32.dll")]
	private static extern int GetObject(IntPtr h, int n, ref BITMAP b);

	[DllImport("gdi32.dll")]
	private static extern int GetDIBits(IntPtr dc, IntPtr bmp, uint start, uint lines, byte[] bits, ref BITMAPINFOHEADER bi, uint usage);

	[DllImport("user32.dll")]
	private static extern IntPtr GetDC(IntPtr h);

	[DllImport("user32.dll")]
	private static extern int ReleaseDC(IntPtr h, IntPtr dc);

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	private static extern IntPtr SHGetFileInfo(string path, uint attr, ref SHFILEINFO fi, uint size, uint flags);

	[DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
	private static extern void SHCreateItemFromParsingName(string path, IntPtr bc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory f);

	public static string Png(string file, int idx, int px)
	{
		LastErr = "";
		if (string.IsNullOrEmpty(file))
		{
			LastErr = "empty path";
			return "";
		}
		bool flag = File.Exists(file) || Directory.Exists(file);
		if (flag)
		{
			try
			{
				IntPtr large;
				IntPtr small;
				int num = SHDefExtractIcon(file, idx, 0u, out large, out small, (uint)(px | 0x100000));
				if (small != IntPtr.Zero)
				{
					DestroyIcon(small);
				}
				if (num == 0 && large != IntPtr.Zero)
				{
					string text = FromIcon(large);
					if (text.Length > 0)
					{
						return text;
					}
				}
				else
				{
					LastErr = LastErr + "SHDef hr=0x" + num.ToString("X") + "; ";
				}
			}
			catch (Exception ex)
			{
				LastErr = LastErr + "SHDef " + ex.Message + "; ";
			}
			try
			{
				IntPtr[] array = new IntPtr[1];
				int[] ids = new int[1];
				uint num2 = PrivateExtractIcons(file, idx, px, px, array, ids, 1u, 0u);
				if (num2 != 0 && num2 != uint.MaxValue && array[0] != IntPtr.Zero)
				{
					string text = FromIcon(array[0]);
					if (text.Length > 0)
					{
						return text;
					}
				}
				else
				{
					LastErr = LastErr + "PEI n=" + num2 + "; ";
				}
			}
			catch (Exception ex2)
			{
				LastErr = LastErr + "PEI " + ex2.Message + "; ";
			}
		}
		else
		{
			LastErr += "not found; ";
		}
		try
		{
			string text = Shell(file, px);
			if (text.Length > 0)
			{
				return text;
			}
		}
		catch (Exception ex3)
		{
			LastErr = LastErr + "IShellItemImageFactory " + ex3.Message + "; ";
		}
		if (flag)
		{
			try
			{
				SHFILEINFO fi = default(SHFILEINFO);
				SHGetFileInfo(file, 0u, ref fi, (uint)Marshal.SizeOf(fi), 256u);
				if (fi.hIcon != IntPtr.Zero)
				{
					string text = FromIcon(fi.hIcon);
					if (text.Length > 0)
					{
						return text;
					}
				}
				else
				{
					LastErr += "SHGFI none; ";
				}
			}
			catch (Exception ex4)
			{
				LastErr = LastErr + "SHGFI " + ex4.Message + "; ";
			}
			try
			{
				using (Icon icon = Icon.ExtractAssociatedIcon(file))
				{
					if (icon != null)
					{
						string text = SaveBmp(icon.ToBitmap());
						if (text.Length > 0)
						{
							return text;
						}
					}
				}
			}
			catch (Exception ex5)
			{
				LastErr = LastErr + "Assoc " + ex5.Message + "; ";
			}
		}
		return "";
	}

	private static string FromIcon(IntPtr hi)
	{
		try
		{
			using (Icon icon = Icon.FromHandle(hi))
			{
				return SaveBmp(icon.ToBitmap());
			}
		}
		catch (Exception ex)
		{
			LastErr = LastErr + "toBitmap " + ex.Message + "; ";
			return "";
		}
		finally
		{
			DestroyIcon(hi);
		}
	}

	private static string SaveBmp(Bitmap bmp)
	{
		using (bmp)
		{
			using (MemoryStream memoryStream = new MemoryStream())
			{
				if (Blank(bmp))
				{
					LastErr += "blank image; ";
					return "";
				}
				bmp.Save(memoryStream, ImageFormat.Png);
				return "data:image/png;base64," + Convert.ToBase64String(memoryStream.ToArray());
			}
		}
	}

	private static bool Blank(Bitmap b)
	{
		try
		{
			int num = Math.Max(1, b.Width / 16);
			for (int i = 0; i < b.Height; i += num)
			{
				for (int j = 0; j < b.Width; j += num)
				{
					if (b.GetPixel(j, i).A > 8)
					{
						return false;
					}
				}
			}
			return true;
		}
		catch
		{
			return false;
		}
	}

	private static string Shell(string path, int px)
	{
		IShellItemImageFactory f;
		SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
		IntPtr hbmp = IntPtr.Zero;
		try
		{
			int image = f.GetImage(new SIZE
			{
				cx = px,
				cy = px
			}, 5, out hbmp);
			if (image != 0 || hbmp == IntPtr.Zero)
			{
				LastErr = LastErr + "GetImage hr=0x" + image.ToString("X") + "; ";
				return "";
			}
			return SaveBmp(FromHBitmap(hbmp));
		}
		finally
		{
			if (hbmp != IntPtr.Zero)
			{
				DeleteObject(hbmp);
			}
			Marshal.ReleaseComObject(f);
		}
	}

	private static Bitmap FromHBitmap(IntPtr hb)
	{
		BITMAP b = default(BITMAP);
		GetObject(hb, Marshal.SizeOf(b), ref b);
		int width = b.width;
		int num = Math.Abs(b.height);
		BITMAPINFOHEADER bi = new BITMAPINFOHEADER
		{
			size = Marshal.SizeOf(typeof(BITMAPINFOHEADER)),
			width = width,
			height = -num,
			planes = 1,
			bitCount = 32
		};
		byte[] array = new byte[width * num * 4];
		IntPtr dC = GetDC(IntPtr.Zero);
		try
		{
			GetDIBits(dC, hb, 0u, (uint)num, array, ref bi, 0u);
		}
		finally
		{
			ReleaseDC(IntPtr.Zero, dC);
		}
		bool flag = false;
		for (int i = 3; i < array.Length; i += 4)
		{
			if (array[i] != 0)
			{
				flag = true;
				break;
			}
		}
		Bitmap bitmap = new Bitmap(width, num, PixelFormat.Format32bppArgb);
		BitmapData bitmapData = bitmap.LockBits(new Rectangle(0, 0, width, num), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
		for (int j = 0; j < array.Length; j += 4)
		{
			int num2 = (flag ? array[j + 3] : byte.MaxValue);
			if (flag && num2 > 0 && num2 < 255)
			{
				array[j] = (byte)Math.Min(255, array[j] * 255 / num2);
				array[j + 1] = (byte)Math.Min(255, array[j + 1] * 255 / num2);
				array[j + 2] = (byte)Math.Min(255, array[j + 2] * 255 / num2);
			}
			array[j + 3] = (byte)num2;
		}
		for (int k = 0; k < num; k++)
		{
			Marshal.Copy(array, k * width * 4, bitmapData.Scan0 + k * bitmapData.Stride, width * 4);
		}
		bitmap.UnlockBits(bitmapData);
		return bitmap;
	}
}
