using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

internal static class LiveThumb
{
	private struct RECT
	{
		public int L;

		public int T;

		public int R;

		public int B;
	}

	private struct SIZE
	{
		public int cx;

		public int cy;
	}

	private struct PROPS
	{
		public uint dwFlags;

		public RECT rcDestination;

		public RECT rcSource;

		public byte opacity;

		public int fVisible;

		public int fSourceClientAreaOnly;
	}

	private struct TME
	{
		public int cbSize;

		public uint dwFlags;

		public IntPtr hwnd;

		public uint hover;
	}

	private class Host : Form
	{
		private int downX = int.MinValue;

		private bool moved;

		private bool tracking;

		protected override bool ShowWithoutActivation
		{
			get
			{
				return true;
			}
		}

		protected override CreateParams CreateParams
		{
			get
			{
				CreateParams createParams = base.CreateParams;
				createParams.ExStyle |= 134742184;
				createParams.Style = int.MinValue;
				return createParams;
			}
		}

		public Host()
		{
			FormBorderStyle = FormBorderStyle.None;
			ShowInTaskbar = false;
			StartPosition = FormStartPosition.Manual;
			BackColor = KeyColor;
			Text = "ClearDock Live";
			Width = 10;
			Height = 10;
		}

		protected override void WndProc(ref Message m)
		{
			switch (m.Msg)
			{
			case 33:
				m.Result = (IntPtr)3;
				break;
			case 513:
				downX = Cursor.Position.X;
				moved = false;
				SetCapture(Handle);
				break;
			case 675:
				tracking = false;
				if (downX == int.MinValue)
				{
					Ev("leave", 0);
				}
				break;
			case 512:
				if (!tracking)
				{
					TME t = new TME
					{
						cbSize = Marshal.SizeOf(typeof(TME)),
						dwFlags = 2u,
						hwnd = Handle
					};
					tracking = TrackMouseEvent(ref t);
				}
				if (downX != int.MinValue)
				{
					int num = Cursor.Position.X - downX;
					if (Math.Abs(num) > 6)
					{
						moved = true;
					}
					if (moved)
					{
						Ev("drag", num);
					}
				}
				break;
			case 514:
				if (downX != int.MinValue)
				{
					int v = Cursor.Position.X - downX;
					downX = int.MinValue;
					ReleaseCapture();
					Ev(moved ? "dragend" : "click", v);
				}
				break;
			case 519:
				break;
			case 520:
				Ev("middle", 0);
				break;
			case 522:
				Ev("wheel", (short)((long)m.WParam >> 16));
				break;
			case 526:
				Ev("wheel", -(short)((long)m.WParam >> 16));
				break;
			default:
				base.WndProc(ref m);
				break;
			}
		}

		protected override void OnHandleCreated(EventArgs e)
		{
			base.OnHandleCreated(e);
			try
			{
				int v = -2;
				DwmSetWindowAttribute(Handle, 34, ref v, 4);
				int v2 = 1;
				DwmSetWindowAttribute(Handle, 33, ref v2, 4);
			}
			catch
			{
			}
			try
			{
				SetLayeredWindowAttributes(Handle, (uint)(KeyColor.R | (KeyColor.G << 8) | (KeyColor.B << 16)), byte.MaxValue, 1u);
			}
			catch
			{
			}
		}
	}

	private static readonly Color KeyColor = Color.FromArgb(1, 2, 3);

	private static int lastPing;

	private static string owner = "";

	private static System.Windows.Forms.Timer dog;

	public static int Starts;

	public static int Stops;

	private static Thread ui;

	private static Host host;

	private static IntPtr thumb = IntPtr.Zero;

	private static long src;

	private static readonly ManualResetEvent ready = new ManualResetEvent(false);

	[DllImport("dwmapi.dll")]
	private static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);

	[DllImport("dwmapi.dll")]
	private static extern int DwmUnregisterThumbnail(IntPtr thumb);

	[DllImport("dwmapi.dll")]
	private static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref PROPS p);

	[DllImport("dwmapi.dll")]
	private static extern int DwmQueryThumbnailSourceSize(IntPtr thumb, out SIZE s);

	[DllImport("dwmapi.dll")]
	private static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);

	[DllImport("dwmapi.dll")]
	private static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT v, int s);

	[DllImport("user32.dll")]
	private static extern bool GetWindowRect(IntPtr h, out RECT r);

	[DllImport("user32.dll")]
	private static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);

	[DllImport("gdi32.dll")]
	private static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);

	[DllImport("gdi32.dll")]
	private static extern IntPtr CreateRectRgn(int l, int t, int r, int b);

	[DllImport("gdi32.dll")]
	private static extern int CombineRgn(IntPtr d, IntPtr a, IntPtr b, int mode);

	[DllImport("gdi32.dll")]
	private static extern bool DeleteObject(IntPtr o);

	[DllImport("user32.dll")]
	private static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);

	[DllImport("user32.dll")]
	private static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);

	[DllImport("user32.dll")]
	private static extern bool ShowWindow(IntPtr h, int cmd);

	[DllImport("user32.dll")]
	private static extern IntPtr SetCapture(IntPtr h);

	[DllImport("user32.dll")]
	private static extern bool ReleaseCapture();

	[DllImport("user32.dll")]
	private static extern bool TrackMouseEvent(ref TME t);

	private static void Log(string s)
	{
		Console.Error.WriteLine("[live] " + s);
	}

	private static void Ev(string act, int v)
	{
		Program.Send(new Dictionary<string, object>
		{
			{ "ev", "livein" },
			{
				"d",
				new Dictionary<string, object>
				{
					{ "act", act },
					{ "v", v }
				}
			}
		});
	}

	private static void Ensure()
	{
		if (ui != null)
		{
			ready.WaitOne(3000);
			return;
		}
		ui = new Thread(() =>
		{
			host = new Host();
			IntPtr handle = host.Handle;
			dog = new System.Windows.Forms.Timer
			{
				Interval = 100
			};
			dog.Tick += (object a, EventArgs b) =>
			{
				if (thumb == IntPtr.Zero)
				{
					if (host.Visible)
					{
						ShowWindow(host.Handle, 0);
						Log("stray host hidden");
					}
				}
				else
				{
					IntPtr h = new IntPtr(src);
					if (!N.IsWindow(h))
					{
						Off("source closed");
					}
					else if (N.IsIconic(h))
					{
						Off("source minimized");
					}
					else if (N.Cloaked(h))
					{
						Off("source cloaked");
					}
					else if (Environment.TickCount - lastPing > 500)
					{
						Off("watchdog: " + owner + " stopped refreshing");
					}
				}
			};
			dog.Start();
			ready.Set();
			Application.Run();
		})
		{
			IsBackground = true,
			Name = "livethumb"
		};
		ui.SetApartmentState(ApartmentState.STA);
		ui.Start();
		ready.WaitOne(3000);
	}

	private static object OnUi(Func<object> f)
	{
		Ensure();
		if (host == null)
		{
			return new Dictionary<string, object>
			{
				{ "ok", false },
				{ "why", "no host" }
			};
		}
		return host.Invoke(f);
	}

	public static object Show(long h, int x, int y, int w, int hh, int radius)
	{
		return Show(h, x, y, w, hh, radius, "folders");
	}

	public static object Show(long h, int x, int y, int w, int hh, int radius, string who)
	{
		IntPtr sh = new IntPtr(h);
		if (!N.IsWindow(sh))
		{
			return R(false, "gone");
		}
		if (N.IsIconic(sh))
		{
			return R(false, "minimized");
		}
		if (N.Cloaked(sh))
		{
			return R(false, "cloaked");
		}
		if (w < 40 || hh < 40)
		{
			return R(false, "rect");
		}
		return OnUi(() =>
		{
			try
			{
				lastPing = Environment.TickCount;
				owner = who ?? "";
				if (thumb != IntPtr.Zero && src != h)
				{
					DwmUnregisterThumbnail(thumb);
					thumb = IntPtr.Zero;
					Stops++;
				}
				bool flag = thumb == IntPtr.Zero;
				if (thumb == IntPtr.Zero)
				{
					int num = DwmRegisterThumbnail(host.Handle, sh, out thumb);
					if (num != 0)
					{
						thumb = IntPtr.Zero;
						return R(false, "register hr 0x" + num.ToString("X"));
					}
					src = h;
				}
				SIZE s;
				DwmQueryThumbnailSourceSize(thumb, out s);
				if (s.cx < 10 || s.cy < 10)
				{
					Off();
					return R(false, "source size " + s.cx + "x" + s.cy);
				}
				RECT rcSource = new RECT
				{
					L = 0,
					T = 0,
					R = s.cx,
					B = s.cy
				};
				RECT r;
				RECT v;
				if (GetWindowRect(sh, out r) && DwmGetWindowAttribute(sh, 9, out v, Marshal.SizeOf(typeof(RECT))) == 0 && v.R > v.L + 10 && v.B > v.T + 10)
				{
					double num2 = (double)s.cx / (double)Math.Max(1, r.R - r.L);
					double num3 = (double)s.cy / (double)Math.Max(1, r.B - r.T);
					rcSource = new RECT
					{
						L = (int)Math.Round((double)(v.L - r.L) * num2),
						T = (int)Math.Round((double)(v.T - r.T) * num3),
						R = (int)Math.Round((double)(v.R - r.L) * num2),
						B = (int)Math.Round((double)(v.B - r.T) * num3)
					};
					rcSource.L = Math.Max(0, rcSource.L);
					rcSource.T = Math.Max(0, rcSource.T);
					rcSource.R = Math.Min(s.cx, rcSource.R);
					rcSource.B = Math.Min(s.cy, rcSource.B);
				}
				SIZE sIZE = new SIZE
				{
					cx = rcSource.R - rcSource.L,
					cy = rcSource.B - rcSource.T
				};
				double num4 = Math.Min((double)w / (double)sIZE.cx, (double)hh / (double)sIZE.cy);
				if (num4 > 0.985)
				{
					num4 = 1.0;
				}
				int num5 = (int)Math.Round((double)sIZE.cx * num4);
				int num6 = (int)Math.Round((double)sIZE.cy * num4);
				int num7 = x + (w - num5) / 2;
				int num8 = y + (hh - num6) / 2;
				int num9 = num7 - x;
				int num10 = num8 - y;
				PROPS p = new PROPS
				{
					dwFlags = 31u,
					rcDestination = new RECT
					{
						L = num9,
						T = num10,
						R = num9 + num5,
						B = num10 + num6
					},
					rcSource = rcSource,
					opacity = byte.MaxValue,
					fVisible = 1,
					fSourceClientAreaOnly = 0
				};
				int num11 = DwmUpdateThumbnailProperties(thumb, ref p);
				if (num11 != 0)
				{
					Off();
					return R(false, "update hr 0x" + num11.ToString("X"));
				}
				SetWindowPos(host.Handle, new IntPtr(-1), x, y, w, hh, 80u);
				int num12 = Math.Max(0, radius * 2);
				IntPtr rgn = CreateRoundRectRgn(0, 0, w + 1, hh + 1, num12, num12);
				SetWindowRgn(host.Handle, rgn, true);
				int num13 = DwmUpdateThumbnailProperties(thumb, ref p);
				if (num13 != 0)
				{
					Off();
					return R(false, "update hr 0x" + num13.ToString("X"));
				}
				if (!host.Visible)
				{
					ShowWindow(host.Handle, 4);
				}
				SetWindowPos(host.Handle, new IntPtr(-1), 0, 0, 0, 0, 83u);
				if (flag)
				{
					Starts++;
					Log("start " + who + " h=" + h + " " + num5 + "x" + num6 + " (src " + sIZE.cx + "x" + sIZE.cy + " frame of " + s.cx + "x" + s.cy + ((num4 == 1.0) ? ", 1:1" : (", scaled " + num4.ToString("0.000"))) + ")");
				}
				Dictionary<string, object> dictionary = R(true, "");
				dictionary["x"] = num7;
				dictionary["k"] = num4;
				dictionary["y"] = num8;
				dictionary["w"] = num5;
				dictionary["h"] = num6;
				dictionary["sw"] = sIZE.cx;
				dictionary["sh"] = sIZE.cy;
				return dictionary;
			}
			catch (Exception ex)
			{
				Off("error " + ex.Message);
				return R(false, "error " + ex.Message);
			}
		});
	}

	private static void Off()
	{
		Off(null);
	}

	private static void Off(string why)
	{
		if (host != null && host.Visible)
		{
			ShowWindow(host.Handle, 0);
		}
		if (thumb != IntPtr.Zero)
		{
			DwmUnregisterThumbnail(thumb);
			thumb = IntPtr.Zero;
			Stops++;
			Log("stop " + owner + " h=" + src + " (" + (why ?? "off") + ")");
			src = 0L;
		}
	}

	public static object Hide()
	{
		return Hide("off");
	}

	public static object Hide(string why)
	{
		if (ui == null)
		{
			return R(true, "");
		}
		return OnUi(() =>
		{
			Off(why);
			return R(true, "");
		});
	}

	public static object Ping(long h)
	{
		if (thumb == IntPtr.Zero)
		{
			return R(false, "off");
		}
		if (h != 0L && h != src)
		{
			return R(false, "other");
		}
		lastPing = Environment.TickCount;
		return R(true, "");
	}

	public static object Size(long h)
	{
		IntPtr h2 = new IntPtr(h);
		if (!N.IsWindow(h2))
		{
			return R(false, "gone");
		}
		N.RECT r;
		if (N.DwmGetWindowAttribute(h2, 9, out r, Marshal.SizeOf(typeof(N.RECT))) != 0)
		{
			N.GetWindowRect(h2, out r);
		}
		N.RECT r2;
		N.GetWindowRect(h2, out r2);
		Dictionary<string, object> dictionary = R(true, "");
		dictionary["w"] = r2.W;
		dictionary["h"] = r2.H;
		dictionary["fw"] = r.W;
		dictionary["fh"] = r.H;
		dictionary["min"] = N.IsIconic(h2);
		return dictionary;
	}

	private static Dictionary<string, object> R(bool ok, string why)
	{
		return new Dictionary<string, object>
		{
			{ "ok", ok },
			{ "why", why }
		};
	}
}
