using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Glass
{
	private struct ACCENT_POLICY
	{
		public int AccentState;

		public int AccentFlags;

		public int GradientColor;

		public int AnimationId;
	}

	private struct WINCOMPATTRDATA
	{
		public int Attribute;

		public IntPtr Data;

		public int SizeOfData;
	}

	private struct MARGINS
	{
		public int l;

		public int r;

		public int t;

		public int b;
	}

	private class GlassForm : Form
	{
		public string Sig = "";

		public string RgnSig = "";

		public int Mode = -1;

		public int Tint;

		public int Corner = -1;

		public bool Comp;

		public CompGlass.Surface Surf;

		public bool ClickThrough;

		public bool NoTopmost;

		public IntPtr AboveHwnd = IntPtr.Zero;

		public int Slot = -1;

		public float SurfW;

		public float SurfH;

		public float SurfR;

		public int LastX = int.MinValue;

		public int LastY;

		public long RcPrev = -1L;

		public long RcBase = -1L;

		public int NotDrawing;

		public Spring Press = new Spring(520f, 46f);

		public Spring Hover = new Spring(170f, 26.1f);

		public Spring PtrX = new Spring(300f, 34.6f);

		public Spring PtrY = new Spring(300f, 34.6f);

		public Spring StrX = new Spring(170f, 9f);

		public Spring StrY = new Spring(170f, 9f);

		public float PressT;

		public float HoverT;

		public bool HasPtr;

		public long ActiveUntil;

		public float Strength = 1f;

		public float TintK = 0.25f;

		public float Fade;

		public bool Panel;

		public int AccentSlot = -1;

		public int ExpX;

		public int ExpY;

		public int ExpW;

		public int ExpH;

		public int Misalign;

		public int BoxMiss;

		public bool Drawn;

		public string AlignWhy = "";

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
				// NoTopmost 用于桌面层小组件（非置顶，严格贴在 desktopWin 正下方，避免盖住文字）
				createParams.ExStyle |= (NoTopmost ? 134217856 : 134217864);
				if (Comp)
				{
					createParams.ExStyle |= 2097152;
				}
				if (ClickThrough || NoTopmost)
				{
					createParams.ExStyle |= 524320;
				}
				createParams.Style = int.MinValue;
				return createParams;
			}
		}

		public GlassForm(bool comp = false, bool clickThrough = false, bool noTopmost = false)
		{
			Comp = comp;
			ClickThrough = clickThrough;
			NoTopmost = noTopmost;
			FormBorderStyle = FormBorderStyle.None;
			ShowInTaskbar = false;
			StartPosition = FormStartPosition.Manual;
			BackColor = Color.Black;
			ControlBox = false;
			Text = "GlassBar Glass";
			Width = 10;
			Height = 10;
		}

		protected override void WndProc(ref Message m)
		{
			if (m.Msg == 33)
			{
				m.Result = (IntPtr)3;
			}
			else if ((ClickThrough || NoTopmost) && m.Msg == 132)
			{
				m.Result = (IntPtr)(-1);
			}
			else
			{
				base.WndProc(ref m);
			}
		}

		protected override void OnHandleCreated(EventArgs e)
		{
			base.OnHandleCreated(e);
			RegisterGlassHandle(Handle, NoTopmost);
			try
			{
				int v = -2;
				DwmSetWindowAttribute(Handle, 34, ref v, 4);
			}
			catch
			{
			}
			if (ClickThrough)
			{
				try
				{
					SetLayeredWindowAttributes(Handle, 0u, byte.MaxValue, 1u);
				}
				catch
				{
				}
			}
		}

		protected override void OnHandleDestroyed(EventArgs e)
		{
			UnregisterGlassHandle(Handle);
			base.OnHandleDestroyed(e);
		}
	}

	public class Spring
	{
		public float X;

		public float V;

		public float T;

		private readonly float k;

		private readonly float c;

		public bool Rest
		{
			get
			{
				if (Math.Abs(T - X) < 0.002f)
				{
					return Math.Abs(V) < 0.01f;
				}
				return false;
			}
		}

		public Spring(float k, float c)
		{
			this.k = k;
			this.c = c;
		}

		public void Step(float dt)
		{
			int num = Math.Max(1, (int)Math.Ceiling(dt / 0.004f));
			float num2 = dt / (float)num;
			for (int i = 0; i < num; i++)
			{
				V += (k * (T - X) - c * V) * num2;
				X += V * num2;
			}
		}

		public void Snap(float v)
		{
			X = (T = v);
			V = 0f;
		}
	}

	private delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);

	private struct RECT
	{
		public int l;

		public int t;

		public int r;

		public int b;
	}

	private struct CPOINT
	{
		public int x;

		public int y;
	}

	private const int ACCENT_DISABLED = 0;

	private const int ACCENT_TRANSPARENTGRADIENT = 2;

	private const int ACCENT_BLURBEHIND = 3;

	private const int ACCENT_ACRYLIC = 4;

	private const int MODE_SBT = 100;

	private const int MODE_COMP = 101;

	private const int MODE_DGLASS = 102;

	private const int DG_PAD = 12;

	private static long appliedSeq = -1L;

	public static string LastInfo = "";

	private const uint SWP_NOACTIVATE = 16u;

	private const uint SWP_SHOWWINDOW = 64u;

	private const uint SWP_NOOWNERZORDER = 512u;

	private static Thread ui;

	private static Control invoker;

	private static readonly Dictionary<string, GlassForm> forms = new Dictionary<string, GlassForm>();

	private static readonly ManualResetEvent ready = new ManualResetEvent(false);

	private static long fxLast;

	private static float fxTime;

	private static bool fxHiRes;

	private static WinEventProc weProc;

	private static bool weOn;

	private static System.Windows.Forms.Timer dgWatch;

	private static long dgBackstop;

	private static System.Windows.Forms.Timer curTimer;

	private static int curX = int.MinValue;

	private static int curY;

	private static bool curDown;

	private const float NEAR_PX = 72f;

	private static Thread fxThread;

	private static readonly AutoResetEvent fxWake = new AutoResetEvent(false);

	private static volatile bool fxRun;

	private static int fxPending;

	private static int fxClockKind = -1;

	public static long FxFrames;

	public static long FxLate;

	private static float fxDtMax;

	[DllImport("user32.dll")]
	private static extern int SetWindowCompositionAttribute(IntPtr h, ref WINCOMPATTRDATA d);

	[DllImport("gdi32.dll")]
	private static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);

	[DllImport("gdi32.dll")]
	private static extern int CombineRgn(IntPtr dst, IntPtr a, IntPtr b, int mode);

	[DllImport("gdi32.dll")]
	private static extern bool DeleteObject(IntPtr o);

	[DllImport("user32.dll")]
	private static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);

	[DllImport("user32.dll")]
	private static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);

	[DllImport("user32.dll")]
	private static extern bool ShowWindow(IntPtr h, int cmd);

	[DllImport("user32.dll")]
	private static extern bool IsWindowVisible(IntPtr h);

	[DllImport("user32.dll")]
	private static extern IntPtr GetWindow(IntPtr h, uint cmd);

	[DllImport("user32.dll")]
	private static extern int GetWindowLong(IntPtr h, int idx);

	private static readonly object GlassHwndLock = new object();
	private static readonly HashSet<long> GlassHwnds = new HashSet<long>();
	private static readonly HashSet<long> NoTopGlassHwnds = new HashSet<long>();

	private static void RegisterGlassHandle(IntPtr h, bool noTopmost)
	{
		if (h == IntPtr.Zero) return;
		lock (GlassHwndLock)
		{
			long key = h.ToInt64();
			GlassHwnds.Add(key);
			if (noTopmost) NoTopGlassHwnds.Add(key);
			else NoTopGlassHwnds.Remove(key);
		}
	}

	private static void UnregisterGlassHandle(IntPtr h)
	{
		if (h == IntPtr.Zero) return;
		lock (GlassHwndLock)
		{
			long key = h.ToInt64();
			GlassHwnds.Remove(key);
			NoTopGlassHwnds.Remove(key);
		}
	}

	public static bool IsOwnGlassWindow(IntPtr h)
	{
		if (h == IntPtr.Zero) return false;
		lock (GlassHwndLock)
		{
			return GlassHwnds.Contains(h.ToInt64());
		}
	}

	private static bool IsNoTopmostGlassHandle(IntPtr h)
	{
		if (h == IntPtr.Zero) return false;
		lock (GlassHwndLock)
		{
			return NoTopGlassHwnds.Contains(h.ToInt64());
		}
	}

	// 检查玻璃窗 h 是否严格紧贴在 target 下方（允许中间夹杂不可见窗口或同属桌面层的其他小组件玻璃窗）
	private static bool IsDirectlyUnder(IntPtr h, IntPtr target)
	{
		if (h == IntPtr.Zero || target == IntPtr.Zero) return true;
		IntPtr cur = GetWindow(h, 3u); // GW_HWNDPREV
		int guard = 0;
		while (cur != IntPtr.Zero && guard++ < 64)
		{
			if (cur == target) return true;
			if (IsWindowVisible(cur) && !IsNoTopmostGlassHandle(cur)) return false;
			cur = GetWindow(cur, 3u);
		}
		return false;
	}

	// 桌面层小组件窗口沉底完成后，立刻将全部桌面小组件玻璃窗压回 targetHwnd 正下方，杜绝遮挡小组件文字
	public static void RestackNoTopmostBelow(IntPtr targetHwnd)
	{
		if (targetHwnd == IntPtr.Zero || ui == null || invoker == null || invoker.IsDisposed) return;
		try
		{
			invoker.Invoke((MethodInvoker)(() =>
			{
				foreach (GlassForm f in forms.Values)
				{
					if (f == null || f.IsDisposed || !f.IsHandleCreated || !f.NoTopmost) continue;
					if (f.AboveHwnd != targetHwnd || !IsWindowVisible(f.Handle)) continue;
					if ((GetWindowLong(f.Handle, -20) & 8) != 0)
					{
						SetWindowPos(f.Handle, new IntPtr(-2), 0, 0, 0, 0, 531u);
					}
					SetWindowPos(f.Handle, targetHwnd, 0, 0, 0, 0, 531u);
				}
			}));
		}
		catch
		{
		}
	}

	[DllImport("dwmapi.dll")]
	private static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);

	[DllImport("dwmapi.dll")]
	private static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);

	[DllImport("dwmapi.dll")]
	private static extern int DwmIsCompositionEnabled(out bool on);

	[DllImport("user32.dll")]
	private static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);

	private static void Ensure()
	{
		if (ui != null)
		{
			ready.WaitOne(3000);
			return;
		}
		ui = new Thread(() =>
		{
			invoker = new Control();
			invoker.CreateControl();
			IntPtr handle = invoker.Handle;
			try
			{
				SysState.Start();
			}
			catch
			{
			}
			ready.Set();
			Application.Run();
		})
		{
			IsBackground = true,
			Name = "glass"
		};
		ui.SetApartmentState(ApartmentState.STA);
		ui.Start();
		ready.WaitOne(3000);
	}

	private static bool Sbt(IntPtr h, bool on)
	{
		int num = 0;
		try
		{
			int v = 1;
			DwmSetWindowAttribute(h, 20, ref v, 4);
			MARGINS m = (on ? new MARGINS
			{
				l = -1,
				r = -1,
				t = -1,
				b = -1
			} : default(MARGINS));
			num |= DwmExtendFrameIntoClientArea(h, ref m);
			int v2 = ((!on) ? 1 : 3);
			num |= DwmSetWindowAttribute(h, 38, ref v2, 4);
		}
		catch (Exception ex)
		{
			LastInfo = "sbt: " + ex.Message;
			return false;
		}
		return num == 0;
	}

	private static bool Accent(IntPtr h, int state, int tint)
	{
		ACCENT_POLICY structure = new ACCENT_POLICY
		{
			AccentState = state,
			AccentFlags = 2,
			GradientColor = tint,
			AnimationId = 0
		};
		int num = Marshal.SizeOf(structure);
		IntPtr intPtr = Marshal.AllocHGlobal(num);
		try
		{
			Marshal.StructureToPtr(structure, intPtr, false);
			WINCOMPATTRDATA d = new WINCOMPATTRDATA
			{
				Attribute = 19,
				Data = intPtr,
				SizeOfData = num
			};
			return SetWindowCompositionAttribute(h, ref d) != 0;
		}
		catch (Exception ex)
		{
			LastInfo = "accent: " + ex.Message;
			return false;
		}
		finally
		{
			Marshal.FreeHGlobal(intPtr);
		}
	}

	private static int I(Dictionary<string, object> m, string k, int def)
	{
		object value;
		if (!m.TryGetValue(k, out value) || value == null)
		{
			return def;
		}
		try
		{
			return Convert.ToInt32(Math.Round(Convert.ToDouble(value)));
		}
		catch
		{
			return def;
		}
	}

	public static object Set(object itemsObj, object aboveObj, long seq)
	{
		Ensure();
		List<Dictionary<string, object>> items = new List<Dictionary<string, object>>();
		ArrayList arrayList = itemsObj as ArrayList;
		if (arrayList != null)
		{
			foreach (object item in arrayList)
			{
				Dictionary<string, object> dictionary = item as Dictionary<string, object>;
				if (dictionary != null)
				{
					items.Add(dictionary);
				}
			}
		}
		IntPtr above = IntPtr.Zero;
		try
		{
			above = new IntPtr(Convert.ToInt64(aboveObj ?? ((object)0)));
		}
		catch
		{
		}
		int shown = 0;
		bool stale = false;
		int accFail = 0;
		invoker.Invoke((MethodInvoker)(() =>
		{
			if (seq >= 0)
			{
				if (seq < appliedSeq)
				{
					stale = true;
					return;
				}
				appliedSeq = seq;
			}
			HashSet<string> hashSet = new HashSet<string>();
			foreach (Dictionary<string, object> item2 in items)
			{
				string text = Convert.ToString(item2.ContainsKey("id") ? item2["id"] : "");
				if (text.Length != 0 && !hashSet.Contains(text))
				{
					int num = I(item2, "x", 0);
					int num2 = I(item2, "y", 0);
					int num3 = I(item2, "w", 0);
					int num4 = I(item2, "h", 0);
					if (num3 >= 4 && num4 >= 4)
					{
						hashSet.Add(text);
						int num5 = Math.Max(0, Math.Min(I(item2, "r", 0), Math.Min(num3, num4) / 2));
						int num6 = Math.Max(0, I(item2, "ring", 0));
						int num7;
						switch (Convert.ToString(item2.ContainsKey("mode") ? item2["mode"] : ""))
						{
						default:
							num7 = 4;
							break;
						case "dglass":
							num7 = 102;
							break;
						case "comp":
							num7 = 101;
							break;
						case "sbt":
							num7 = 100;
							break;
						case "blur":
							num7 = 3;
							break;
						}
						int num8 = num7;
						int num9 = I(item2, "tint", 16777216);
						int num10 = I(item2, "corner", 2);
						bool flag = I(item2, "rgn", 0) != 0;
						IntPtr intPtr = above;
						if (item2.ContainsKey("above"))
						{
							try
							{
								intPtr = new IntPtr(Convert.ToInt64(item2["above"]));
							}
							catch
							{
							}
						}
						bool flag2 = num8 == 101;
						bool flag3 = num8 == 102 && I(item2, "ct", 1) != 0;
						bool flagNoTop = I(item2, "notop", 0) != 0;
						GlassForm value;
						if (forms.TryGetValue(text, out value) && !value.IsDisposed && (value.Comp != flag2 || value.ClickThrough != flag3 || value.NoTopmost != flagNoTop))
						{
							try
							{
								if (value.Slot > 0)
								{
									DwmGlass.Release(value.Slot);
								}
								value.Slot = -1;
								value.Close();
								value.Dispose();
							}
							catch
							{
							}
							value = null;
							forms.Remove(text);
						}
						if (value == null || !forms.TryGetValue(text, out value) || value.IsDisposed)
						{
							value = new GlassForm(flag2, flag3, flagNoTop);
							forms[text] = value;
							IntPtr handle = value.Handle;
						}
						if (num8 == 102)
						{
							if (value.Slot < 0)
							{
								value.Slot = DwmGlass.Claim();
								if (value.Slot > 0)
								{
									value.RcBase = DwmGlass.RenderCount(value.Slot);
									value.Drawn = false;
									value.Misalign = 0;
									value.BoxMiss = 0;
								}
							}
							DgWatchStart();
							if (value.Slot < 0)
							{
								accFail++;
								LastInfo = "dglass: no free slot / no section";
								if (value.IsHandleCreated && IsWindowVisible(value.Handle))
								{
									ShowWindow(value.Handle, 0);
								}
								value.Sig = "";
								value.Mode = -1;
								value.AccentSlot = -1;
								continue;
							}
							if (value.Mode != num8 || value.AccentSlot != value.Slot)
							{
								if (value.Mode == 100)
								{
									Sbt(value.Handle, false);
								}
								MARGINS m = new MARGINS
								{
									l = -1,
									r = -1,
									t = -1,
									b = -1
								};
								DwmExtendFrameIntoClientArea(value.Handle, ref m);
								if (!Accent(value.Handle, 2, (int)DwmGlass.SlotColor(value.Slot)))
								{
									accFail++;
									value.AccentSlot = -1;
								}
								else
								{
									value.AccentSlot = value.Slot;
								}
								value.RcPrev = value.RcBase;
								value.NotDrawing = 0;
							}
							value.Mode = num8;
							value.Tint = num9;
							if (value.LastX != int.MinValue && (num != value.LastX || num2 != value.LastY))
							{
								value.StrX.V += Math.Max(-30f, Math.Min(30f, (float)(num - value.LastX) * 0.08f));
								value.StrY.V += Math.Max(-30f, Math.Min(30f, (float)(num2 - value.LastY) * 0.08f));
								Kick(value);
							}
							value.LastX = num;
							value.LastY = num2;
							value.SurfW = num3;
							value.SurfH = num4;
							value.SurfR = Math.Max(0, Math.Min(I(item2, "r", 0), Math.Min(num3, num4) / 2));
							value.ExpX = num;
							value.ExpY = num2;
							value.ExpW = num3;
							value.ExpH = num4;
							value.Strength = (float)I(item2, "gs", 100) / 100f;
							value.TintK = Clamp((float)I(item2, "tn", 25) / 100f, 0f, 0.8f);
							value.Panel = I(item2, "pn", 0) != 0;
							float num11 = 1f - Clamp((float)I(item2, "op", 100) / 100f, 0f, 1f);
							if (Math.Abs(num11 - value.Fade) > 0.001f)
							{
								value.Fade = num11;
							}
							DgWrite(value);
							Kick(value);
							num -= 12;
							num2 -= 12;
							num3 += 24;
							num4 += 24;
							num10 = 1;
							flag = false;
							num6 = 0;
						}
						else if (flag2)
						{
							if (value.Surf == null)
							{
								int v = 1;
								DwmSetWindowAttribute(value.Handle, 17, ref v, 4);
								value.Surf = CompGlass.Attach(value.Handle);
								if (value.Surf == null)
								{
									accFail++;
									LastInfo = "comp: " + CompGlass.Error;
								}
							}
							if (value.Surf != null)
							{
								CompGlass.Update(value.Surf, num3, num4, num5, num9);
							}
							value.Mode = num8;
							value.Tint = num9;
							num10 = 1;
							flag = false;
						}
						else if (value.Mode != num8 || value.Tint != num9)
						{
							if (value.Mode == 102)
							{
								MARGINS m2 = default(MARGINS);
								DwmExtendFrameIntoClientArea(value.Handle, ref m2);
							}
							bool flag4;
							if (num8 == 100)
							{
								Accent(value.Handle, 0, 0);
								flag4 = Sbt(value.Handle, true);
							}
							else
							{
								if (value.Mode == 100)
								{
									Sbt(value.Handle, false);
								}
								flag4 = Accent(value.Handle, num8, num9);
							}
							if (!flag4)
							{
								accFail++;
							}
							value.Mode = num8;
							value.Tint = num9;
						}
						if (value.Corner != num10)
						{
							int v2 = num10;
							try
							{
								if (DwmSetWindowAttribute(value.Handle, 33, ref v2, 4) != 0)
								{
									LastInfo = "corner pref failed";
								}
							}
							catch (Exception ex)
							{
								LastInfo = "corner: " + ex.Message;
							}
							value.Corner = num10;
						}
						string text2 = num3 + "x" + num4 + "r" + num5 + "g" + num6 + (flag ? "R" : "N");
						if (text2 != value.RgnSig && !flag)
						{
							SetWindowRgn(value.Handle, IntPtr.Zero, true);
							value.RgnSig = text2;
						}
						if (text2 != value.RgnSig)
						{
							IntPtr intPtr2 = CreateRoundRectRgn(0, 0, num3 + 1, num4 + 1, num5 * 2, num5 * 2);
							if (num6 > 0 && num3 > 2 * num6 + 4 && num4 > 2 * num6 + 4)
							{
								int num12 = Math.Max(0, num5 - num6);
								IntPtr intPtr3 = CreateRoundRectRgn(num6, num6, num3 - num6 + 1, num4 - num6 + 1, num12 * 2, num12 * 2);
								CombineRgn(intPtr2, intPtr2, intPtr3, 4);
								DeleteObject(intPtr3);
							}
							SetWindowRgn(value.Handle, intPtr2, true);
							value.RgnSig = text2;
						}
						value.AboveHwnd = intPtr;
						string text3 = num + "," + num2 + "," + text2 + "@" + intPtr.ToInt64();
						bool flag5 = IsWindowVisible(value.Handle);
						bool zBad = value.NoTopmost && intPtr != IntPtr.Zero && !IsDirectlyUnder(value.Handle, intPtr);
						if (text3 != value.Sig || !flag5 || zBad)
						{
							IntPtr insertAfter = (intPtr != IntPtr.Zero) ? intPtr : (value.NoTopmost ? new IntPtr(1) : new IntPtr(-1));
							if (!flag5)
							{
								if (value.NoTopmost)
								{
									// 确保处于非置顶层后，通过 SWP_SHOWWINDOW(0x40) 原子化显示并精确插入 desktopWin 正下方，
									// 避免先 SetWindowPos 后 ShowWindow(SW_SHOWNOACTIVATE) 把液态玻璃窗弹到文字上方！
									SetWindowPos(value.Handle, new IntPtr(-2), num, num2, num3, num4, 531u);
								}
								SetWindowPos(value.Handle, insertAfter, num, num2, num3, num4, 592u);
								if (value.NoTopmost)
								{
									SetWindowPos(value.Handle, insertAfter, 0, 0, 0, 0, 531u);
								}
							}
							else
							{
								if (value.NoTopmost && ((GetWindowLong(value.Handle, -20) & 8) != 0))
								{
									SetWindowPos(value.Handle, new IntPtr(-2), 0, 0, 0, 0, 531u);
								}
								SetWindowPos(value.Handle, insertAfter, num, num2, num3, num4, 528u);
							}
							value.Sig = text3;
						}
						shown++;
					}
				}
			}
			foreach (KeyValuePair<string, GlassForm> form in forms)
			{
				if (!hashSet.Contains(form.Key) && !form.Value.IsDisposed && form.Value.IsHandleCreated)
				{
					if (IsWindowVisible(form.Value.Handle))
					{
						ShowWindow(form.Value.Handle, 0);
					}
					form.Value.Sig = "";
					if (form.Value.Mode == 102 && form.Value.Slot > 0)
					{
						DwmGlass.Release(form.Value.Slot);
						form.Value.Slot = -1;
						form.Value.Mode = -1;
						form.Value.AccentSlot = -1;
						form.Value.HasPtr = false;
						form.Value.HoverT = 0f;
						form.Value.PressT = 0f;
						form.Value.Drawn = false;
					}
				}
			}
		}));
		int visible = 0;
		try
		{
			invoker.Invoke((MethodInvoker)(() =>
			{
				foreach (GlassForm value2 in forms.Values)
				{
					if (!value2.IsDisposed && value2.IsHandleCreated && IsWindowVisible(value2.Handle))
					{
						visible++;
					}
				}
			}));
		}
		catch
		{
		}
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "shown", shown },
			{ "visible", visible },
			{ "stale", stale },
			{ "accentFail", accFail },
			{ "info", LastInfo }
		};
	}

	[DllImport("winmm.dll")]
	private static extern uint timeBeginPeriod(uint p);

	[DllImport("winmm.dll")]
	private static extern uint timeEndPeriod(uint p);

	[DllImport("user32.dll")]
	private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);

	[DllImport("user32.dll")]
	private static extern IntPtr GetAncestor(IntPtr h, uint flags);

	[DllImport("user32.dll")]
	private static extern bool GetWindowRect(IntPtr h, out RECT r);

	private static void DgWatchStart()
	{
		if (!weOn)
		{
			weOn = true;
			weProc = OnWinEvent;
			SetWinEventHook(3u, 23u, IntPtr.Zero, weProc, 0u, 0u, 2u);
			SetWinEventHook(32770u, 32772u, IntPtr.Zero, weProc, 0u, 0u, 2u);
			SetWinEventHook(32779u, 32792u, IntPtr.Zero, weProc, 0u, 0u, 2u);
		}
		if (dgWatch == null)
		{
			dgWatch = new System.Windows.Forms.Timer
			{
				Interval = 100
			};
			dgWatch.Tick += (object s, EventArgs e) =>
			{
				DgWatchTick();
			};
			dgWatch.Start();
		}
		if (curTimer == null)
		{
			curTimer = new System.Windows.Forms.Timer
			{
				Interval = 8
			};
			curTimer.Tick += (object s, EventArgs e) =>
			{
				CursorTick();
			};
			curTimer.Start();
		}
	}

	[DllImport("user32.dll")]
	private static extern bool GetCursorPos(out CPOINT p);

	[DllImport("user32.dll")]
	private static extern short GetAsyncKeyState(int vk);

	private static void CursorTick()
	{
		CPOINT p;
		if (!GetCursorPos(out p))
		{
			return;
		}
		bool flag = (GetAsyncKeyState((N.GetSystemMetrics(23) == 0) ? 1 : 2) & 0x8000) != 0;
		bool flag2 = p.x != curX || p.y != curY || flag != curDown;
		curX = p.x;
		curY = p.y;
		curDown = flag;
		bool flag3 = false;
		GlassForm glassForm = null;
		long num = long.MaxValue;
		foreach (GlassForm value in forms.Values)
		{
			RECT r;
			if (value.IsDisposed || value.Mode != 102 || value.Slot < 0 || !value.IsHandleCreated || !IsWindowVisible(value.Handle) || !GetWindowRect(value.Handle, out r))
			{
				continue;
			}
			int num2 = r.l + 12;
			int num3 = r.t + 12;
			int num4 = r.r - 12;
			int num5 = r.b - 12;
			if ((float)p.x >= (float)num2 - 72f && (float)p.x < (float)num4 + 72f && (float)p.y >= (float)num3 - 72f && (float)p.y < (float)num5 + 72f)
			{
				flag3 = true;
			}
			if (p.x >= num2 && p.x < num4 && p.y >= num3 && p.y < num5)
			{
				long num6 = (long)(num4 - num2) * (long)(num5 - num3);
				if (num6 < num)
				{
					num = num6;
					glassForm = value;
				}
			}
		}
		foreach (GlassForm value2 in forms.Values)
		{
			if (value2.IsDisposed || value2.Mode != 102 || value2.Slot < 0 || !value2.IsHandleCreated)
			{
				continue;
			}
			bool hasPtr = value2.HasPtr;
			float num7 = 0f;
			float num8 = 0f;
			if (value2 == glassForm)
			{
				RECT r2;
				GetWindowRect(value2.Handle, out r2);
				float num9 = p.x - (r2.l + 12);
				float num10 = p.y - (r2.t + 12);
				if (!hasPtr)
				{
					value2.PtrX.Snap(num9);
					value2.PtrY.Snap(num10);
				}
				value2.PtrX.T = num9;
				value2.PtrY.T = num10;
				value2.HasPtr = true;
				num7 = 1f;
				num8 = (flag ? 1f : 0f);
			}
			else
			{
				value2.HasPtr = false;
			}
			if ((flag2 && ((value2 == glassForm) | hasPtr)) || num7 != value2.HoverT || num8 != value2.PressT)
			{
				value2.HoverT = num7;
				value2.PressT = num8;
				Kick(value2);
			}
		}
		int num11 = (flag3 ? 8 : 33);
		if (curTimer.Interval != num11)
		{
			curTimer.Interval = num11;
		}
	}

	private static void OnWinEvent(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time)
	{
		RECT r;
		if (obj != 0 || child != 0 || hwnd == IntPtr.Zero || GetAncestor(hwnd, 2u) != hwnd || !GetWindowRect(hwnd, out r))
		{
			return;
		}
		foreach (GlassForm value in forms.Values)
		{
			RECT r2;
			if (!value.IsDisposed && value.Mode == 102 && value.Slot >= 0 && value.IsHandleCreated && !(value.Handle == hwnd) && GetWindowRect(value.Handle, out r2) && r.l < r2.r && r2.l < r.r && r.t < r2.b && r2.t < r.b)
			{
				value.ActiveUntil = Environment.TickCount + 1200;
				Kick(value);
			}
		}
	}

	private static void DgWatchTick()
	{
		List<int> list = new List<int>();
		foreach (GlassForm value in forms.Values)
		{
			if (!value.IsDisposed && value.Mode == 102 && value.Slot > 0)
			{
				list.Add(value.Slot);
			}
		}
		if (list.Count == 0)
		{
			return;
		}
		int num = DwmGlass.TakeRepaint(list.ToArray());
		bool flag = Environment.TickCount - dgBackstop > 1000;
		if (flag)
		{
			dgBackstop = Environment.TickCount;
		}
		foreach (GlassForm value2 in forms.Values)
		{
			if (!value2.IsDisposed && value2.Mode == 102 && value2.Slot >= 0 && value2.IsHandleCreated && IsWindowVisible(value2.Handle))
			{
				if ((num & (1 << value2.Slot)) != 0)
				{
					value2.ActiveUntil = Environment.TickCount + 500;
					Kick(value2);
				}
				else if (flag)
				{
					value2.Invalidate();
				}
			}
		}
	}

	[DllImport("dcomp.dll")]
	private static extern uint DCompositionWaitForCompositorClock(uint count, IntPtr handles, uint timeoutMs);

	[DllImport("dwmapi.dll")]
	private static extern int DwmFlush();

	private static void WaitFrame()
	{
		long timestamp = Stopwatch.GetTimestamp();
		if (fxClockKind <= 0)
		{
			try
			{
				fxClockKind = ((DCompositionWaitForCompositorClock(0u, IntPtr.Zero, 20u) == uint.MaxValue) ? 1 : 0);
			}
			catch (EntryPointNotFoundException)
			{
				fxClockKind = 1;
			}
			catch (DllNotFoundException)
			{
				fxClockKind = 1;
			}
		}
		else if (fxClockKind == 1 && DwmFlush() != 0)
		{
			fxClockKind = 2;
		}
		if (fxClockKind == 2)
		{
			Thread.Sleep(8);
		}
		if ((double)(Stopwatch.GetTimestamp() - timestamp) * 1000.0 / (double)Stopwatch.Frequency < 2.0)
		{
			Thread.Sleep(4);
		}
	}

	private static void FxLoop()
	{
		while (true)
		{
			fxWake.WaitOne();
			while (fxRun)
			{
				WaitFrame();
				if (!fxRun)
				{
					break;
				}
				if (Interlocked.CompareExchange(ref fxPending, 1, 0) == 0)
				{
					try
					{
						invoker.BeginInvoke(new MethodInvoker(FxTick));
					}
					catch
					{
						Interlocked.Exchange(ref fxPending, 0);
					}
				}
				else
				{
					Interlocked.Increment(ref FxLate);
				}
			}
		}
	}

	private static void Kick(GlassForm f)
	{
		f.ActiveUntil = Environment.TickCount + 400;
		if (fxThread == null)
		{
			fxThread = new Thread(FxLoop)
			{
				IsBackground = true,
				Name = "glass-frame-clock",
				Priority = ThreadPriority.AboveNormal
			};
			fxThread.Start();
		}
		if (!fxRun)
		{
			fxLast = Stopwatch.GetTimestamp();
			if (!fxHiRes)
			{
				timeBeginPeriod(1u);
				fxHiRes = true;
			}
			fxRun = true;
			fxWake.Set();
		}
	}

	private static void FxTick()
	{
		Interlocked.Exchange(ref fxPending, 0);
		if (!fxRun)
		{
			return;
		}
		long timestamp = Stopwatch.GetTimestamp();
		float num = Math.Min(0.05f, (float)(timestamp - fxLast) / (float)Stopwatch.Frequency);
		fxLast = timestamp;
		fxTime += num;
		FxFrames++;
		if (num > fxDtMax)
		{
			fxDtMax = num;
		}
		if (curTimer != null)
		{
			CursorTick();
		}
		bool flag = false;
		foreach (GlassForm value in forms.Values)
		{
			if (!value.IsDisposed && value.Mode == 102 && value.Slot >= 0)
			{
				value.Press.T = value.PressT;
				value.Hover.T = value.HoverT;
				value.StrX.T = 0f;
				value.StrY.T = 0f;
				value.Press.Step(num);
				value.Hover.Step(num);
				value.PtrX.Step(num);
				value.PtrY.Step(num);
				value.StrX.Step(num);
				value.StrY.Step(num);
				bool flag2 = !value.Press.Rest || !value.Hover.Rest || !value.PtrX.Rest || !value.PtrY.Rest || !value.StrX.Rest || !value.StrY.Rest;
				if (flag2 || value.HoverT > 0f)
				{
					value.ActiveUntil = Environment.TickCount + 300;
				}
				if ((Environment.TickCount - value.ActiveUntil < 0) | flag2)
				{
					DgWrite(value);
					value.Invalidate();
					flag = true;
				}
			}
		}
		if (!flag)
		{
			fxRun = false;
			if (fxHiRes)
			{
				timeEndPeriod(1u);
				fxHiRes = false;
			}
		}
	}

	private static void DgWrite(GlassForm f)
	{
		if (f.Slot >= 0 && !(f.SurfW < 4f))
		{
			float num = 12f + f.SurfW / 2f;
			float num2 = 12f + f.SurfH / 2f;
			DwmGlass.Shape[] subs = new DwmGlass.Shape[1]
			{
				new DwmGlass.Shape
				{
					cx = num,
					cy = num2,
					hw = f.SurfW / 2f,
					hh = f.SurfH / 2f,
					r = f.SurfR
				}
			};
			float num3 = Clamp(f.Strength, 0.5f, 1.5f);
			DwmGlass.Look l = new DwmGlass.Look
			{
				refract = 1.45f * num3,
				bevel = Math.Min(26f, Math.Max(10f, Math.Min(f.SurfW, f.SurfH) * 0.4f)),
				disp = 1f * num3,
				frost = 0.25f,
				tint = f.TintK,
				highlight = 1f,
				shadow = 1f,
				smoothK = 40f,
				rimSoft = 1.5f,
				profile = 1.6f * num3,
				fade = f.Fade
			};
			DwmGlass.Live v = new DwmGlass.Live
			{
				px = (f.HasPtr ? (12f + f.PtrX.X) : num),
				py = (f.HasPtr ? (12f + f.PtrY.X) : (num2 - f.SurfH)),
				hover = Clamp(f.Hover.X, 0f, 1f),
				press = Clamp(f.Press.X, 0f, 1.2f),
				lift = Clamp(f.Hover.X, 0f, 1f),
				stretchX = f.StrX.X,
				stretchY = f.StrY.X,
				time = fxTime
			};
			DwmGlass.Write(f.Slot, f.Handle, subs, l, v);
		}
	}

	private static float Clamp(float v, float a, float b)
	{
		if (!(v < a))
		{
			if (!(v > b))
			{
				return v;
			}
			return b;
		}
		return a;
	}

	public static object Fx(Dictionary<string, object> m)
	{
		if (ui == null || curTimer != null)
		{
			return false;
		}
		string id = Convert.ToString(m.ContainsKey("gid") ? m["gid"] : "");
		invoker.BeginInvoke((MethodInvoker)(() =>
		{
			GlassForm value;
			if (forms.TryGetValue(id, out value) && !value.IsDisposed && value.Mode == 102)
			{
				if (m.ContainsKey("px") && m["px"] != null)
				{
					float num = Convert.ToSingle(m["px"]);
					float num2 = Convert.ToSingle(m["py"]);
					if (!value.HasPtr)
					{
						value.PtrX.Snap(num);
						value.PtrY.Snap(num2);
					}
					value.PtrX.T = num;
					value.PtrY.T = num2;
					value.HasPtr = true;
				}
				else
				{
					value.HasPtr = false;
				}
				value.HoverT = ((I(m, "hover", 0) != 0) ? 1f : 0f);
				int num3 = I(m, "press", -1);
				if (num3 >= 0)
				{
					value.PressT = ((num3 != 0) ? 1f : 0f);
				}
				Kick(value);
			}
		}));
		return true;
	}

	public static object DStatus()
	{
		string why;
		bool flag = DwmGlass.Available(out why);
		List<object> list = new List<object>();
		if (ui != null)
		{
			invoker.Invoke((MethodInvoker)(() =>
			{
				Dictionary<int, int> dictionary2 = new Dictionary<int, int>();
				foreach (GlassForm value4 in forms.Values)
				{
					if (!value4.IsDisposed && value4.IsHandleCreated && value4.Mode == 102 && value4.Slot > 0 && IsWindowVisible(value4.Handle))
					{
						int value;
						dictionary2.TryGetValue(value4.Slot, out value);
						dictionary2[value4.Slot] = value + 1;
					}
				}
				foreach (KeyValuePair<string, GlassForm> form in forms)
				{
					GlassForm value2 = form.Value;
					// 桌面层小组件玻璃（液态玻璃 / 毛玻璃）周期性 Z 序守护：若因焦点/Win+D 飘到 desktopWin 上方，立即压回正下方
					if (!value2.IsDisposed && value2.IsHandleCreated && value2.NoTopmost && value2.AboveHwnd != IntPtr.Zero && IsWindowVisible(value2.Handle))
					{
						if (!IsDirectlyUnder(value2.Handle, value2.AboveHwnd))
						{
							if ((GetWindowLong(value2.Handle, -20) & 8) != 0)
							{
								SetWindowPos(value2.Handle, new IntPtr(-2), 0, 0, 0, 0, 531u);
							}
							SetWindowPos(value2.Handle, value2.AboveHwnd, 0, 0, 0, 0, 531u);
						}
					}
					if (!value2.IsDisposed && value2.IsHandleCreated && value2.Mode == 102 && value2.Slot >= 0 && IsWindowVisible(value2.Handle))
					{
						long num = DwmGlass.RenderCount(value2.Slot);
						bool flag2 = value2.RcPrev >= 0 && num > value2.RcPrev;
						if (value2.RcPrev >= 0 && !flag2)
						{
							value2.NotDrawing++;
						}
						else if (flag2)
						{
							value2.NotDrawing = 0;
						}
						if (flag2)
						{
							value2.Drawn = true;
						}
						value2.RcPrev = num;
						DgWrite(value2);
						value2.Invalidate();
						string text = "";
						int value3;
						dictionary2.TryGetValue(value2.Slot, out value3);
						if (value3 != 1)
						{
							string[] array = new string[5] { "slot ", null, null, null, null };
							int slot = value2.Slot;
							array[1] = slot.ToString();
							array[2] = " shared by ";
							array[3] = value3.ToString();
							array[4] = " windows";
							text = string.Concat(array);
						}
						DwmGlass.ReadBack readBack = DwmGlass.Read(value2.Slot);
						RECT r;
						bool windowRect = GetWindowRect(value2.Handle, out r);
						if (text == "" && !readBack.ok)
						{
							text = "shared memory unreadable";
						}
						if (text == "" && (readBack.hwnd != value2.Handle.ToInt64() || readBack.owner != Process.GetCurrentProcess().Id || (readBack.flags & 1) == 0))
						{
							text = "slot not ours (hwnd/owner/flags)";
						}
						if (text == "" && (!windowRect || Math.Abs(r.l - (value2.ExpX - 12)) > 1 || Math.Abs(r.t - (value2.ExpY - 12)) > 1 || Math.Abs(r.r - r.l - (value2.ExpW + 24)) > 1 || Math.Abs(r.b - r.t - (value2.ExpH + 24)) > 1))
						{
							text = "window " + r.l + "," + r.t + " " + (r.r - r.l) + "x" + (r.b - r.t) + " != surface+pad " + (value2.ExpX - 12) + "," + (value2.ExpY - 12) + " " + (value2.ExpW + 24) + "x" + (value2.ExpH + 24);
						}
						if (text == "")
						{
							float num2 = (float)r.l + readBack.cx - readBack.hw;
							float num3 = (float)r.t + readBack.cy - readBack.hh;
							if (Math.Abs(num2 - (float)value2.ExpX) > 1f || Math.Abs(num3 - (float)value2.ExpY) > 1f || Math.Abs(2f * readBack.hw - (float)value2.ExpW) > 1f || Math.Abs(2f * readBack.hh - (float)value2.ExpH) > 1f)
							{
								string[] array2 = new string[16]
								{
									"shape ",
									num2.ToString("0"),
									",",
									num3.ToString("0"),
									" ",
									(2f * readBack.hw).ToString("0"),
									"x",
									(2f * readBack.hh).ToString("0"),
									" != element ",
									null,
									null,
									null,
									null,
									null,
									null,
									null
								};
								int slot = value2.ExpX;
								array2[9] = slot.ToString();
								array2[10] = ",";
								slot = value2.ExpY;
								array2[11] = slot.ToString();
								array2[12] = " ";
								slot = value2.ExpW;
								array2[13] = slot.ToString();
								array2[14] = "x";
								slot = value2.ExpH;
								array2[15] = slot.ToString();
								text = string.Concat(array2);
							}
							else if (readBack.cx - readBack.hw < -0.5f || readBack.cy - readBack.hh < -0.5f || readBack.cx + readBack.hw > (float)(r.r - r.l) + 0.5f || readBack.cy + readBack.hh > (float)(r.b - r.t) + 0.5f)
							{
								text = "shape outside its window";
							}
						}
						if (text == "" && value2.Drawn && readBack.br > readBack.bl)
						{
							float num4 = readBack.br - readBack.bl;
							float num5 = readBack.bb - readBack.bt;
							if (Math.Abs(num4 - (float)(r.r - r.l)) > 2f || Math.Abs(num5 - (float)(r.b - r.t)) > 2f)
							{
								if (++value2.BoxMiss >= 3)
								{
									text = "drawn box " + num4.ToString("0") + "x" + num5.ToString("0") + " != window " + (r.r - r.l) + "x" + (r.b - r.t);
								}
							}
							else
							{
								value2.BoxMiss = 0;
							}
						}
						if (text != "")
						{
							value2.Misalign++;
						}
						else
						{
							value2.Misalign = 0;
						}
						value2.AlignWhy = text;
						list.Add(new Dictionary<string, object>
						{
							{ "id", form.Key },
							{ "slot", value2.Slot },
							{ "rc", num },
							{ "drawing", flag2 },
							{ "drawn", value2.Drawn },
							{ "miss", value2.NotDrawing },
							{
								"aligned",
								value2.Misalign < 2
							},
							{ "why", text }
						});
					}
				}
			}));
		}
		Dictionary<string, object> dictionary = SysState.Snapshot();
		dictionary["clock"] = fxClockKind;
		dictionary["frames"] = FxFrames;
		dictionary["late"] = FxLate;
		dictionary["dtMaxMs"] = Math.Round(fxDtMax * 1000f, 1);
		fxDtMax = 0f;
		return new Dictionary<string, object>
		{
			{ "available", flag },
			{ "why", why },
			{ "forms", list },
			{ "sys", dictionary }
		};
	}

	public static object Probe(object ptsObj)
	{
		List<int[]> list = new List<int[]>();
		ArrayList arrayList = ptsObj as ArrayList;
		if (arrayList == null)
		{
			return list;
		}
		try
		{
			using (Bitmap bitmap = new Bitmap(1, 1))
			{
				using (Graphics graphics = Graphics.FromImage(bitmap))
				{
					foreach (object item in arrayList)
					{
						ArrayList arrayList2 = item as ArrayList;
						if (arrayList2 != null && arrayList2.Count >= 2)
						{
							int num = Convert.ToInt32(arrayList2[0]);
							int num2 = Convert.ToInt32(arrayList2[1]);
							graphics.CopyFromScreen(num, num2, 0, 0, new Size(1, 1));
							Color pixel = bitmap.GetPixel(0, 0);
							list.Add(new int[5] { num, num2, pixel.R, pixel.G, pixel.B });
						}
					}
				}
			}
		}
		catch (Exception ex)
		{
			LastInfo = "probe: " + ex.Message;
		}
		return list;
	}

	public static object Caps()
	{
		int num = -1;
		int num2 = Environment.OSVersion.Version.Build;
		bool on = false;
		string value = "";
		string value2 = "";
		try
		{
			using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"))
			{
				object obj = ((registryKey == null) ? null : registryKey.GetValue("EnableTransparency"));
				if (obj != null)
				{
					num = Convert.ToInt32(obj);
				}
			}
		}
		catch
		{
		}
		try
		{
			using (RegistryKey registryKey2 = Registry.LocalMachine.OpenSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"))
			{
				if (registryKey2 != null)
				{
					num2 = Convert.ToInt32(registryKey2.GetValue("CurrentBuildNumber") ?? ((object)num2));
					value = Convert.ToString(registryKey2.GetValue("UBR"));
					value2 = Convert.ToString(registryKey2.GetValue("DisplayVersion"));
				}
			}
		}
		catch
		{
		}
		try
		{
			DwmIsCompositionEnabled(out on);
		}
		catch
		{
		}
		return new Dictionary<string, object>
		{
			{ "transparency", num },
			{ "build", num2 },
			{ "ubr", value },
			{ "display", value2 },
			{ "composition", on }
		};
	}

	public static object HideAll()
	{
		if (ui == null)
		{
			return true;
		}
		invoker.Invoke((MethodInvoker)(() =>
		{
			foreach (GlassForm value in forms.Values)
			{
				if (!value.IsDisposed && value.IsHandleCreated)
				{
					if (IsWindowVisible(value.Handle))
					{
						ShowWindow(value.Handle, 0);
					}
					value.Sig = "";
				}
			}
		}));
		return true;
	}

	public static void Shutdown()
	{
		if (ui == null)
		{
			return;
		}
		try
		{
			invoker.Invoke((MethodInvoker)(() =>
			{
				foreach (GlassForm value in forms.Values)
				{
					try
					{
						if (value.Slot > 0)
						{
							DwmGlass.Release(value.Slot);
						}
						value.Close();
					}
					catch
					{
					}
				}
				Application.ExitThread();
			}));
		}
		catch
		{
		}
	}
}
