using System;
using System.Numerics;
using System.Runtime.InteropServices;
using Windows.UI;
using Windows.UI.Composition;
using Windows.UI.Composition.Desktop;

internal static class CompGlass
{
	[ComImport]
	[Guid("29E691FA-4567-4DCA-B319-D0F207EB6807")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface ICompositorDesktopInterop
	{
		void CreateDesktopWindowTarget(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool topmost, out IntPtr target);

		void EnsureOnThread(uint tid);
	}

	private struct DQOPT
	{
		public int size;

		public int type;

		public int apartment;
	}

	public class Surface
	{
		public DesktopWindowTarget Target;

		public ContainerVisual Root;

		public SpriteVisual Back;

		public SpriteVisual Tint;

		public CompositionRoundedRectangleGeometry Geo;
	}

	private static IntPtr dq = IntPtr.Zero;

	private static Compositor comp;

	public static string Error = "";

	[DllImport("CoreMessaging.dll")]
	private static extern int CreateDispatcherQueueController(DQOPT o, out IntPtr ctrl);

	public static bool Ready()
	{
		if (comp != null)
		{
			return true;
		}
		try
		{
			if (dq == IntPtr.Zero)
			{
				int num = CreateDispatcherQueueController(new DQOPT
				{
					size = Marshal.SizeOf(typeof(DQOPT)),
					type = 2,
					apartment = 2
				}, out dq);
				if (num != 0)
				{
					Error = "dispatcher queue hr 0x" + num.ToString("X");
					return false;
				}
			}
			comp = new Compositor();
			return true;
		}
		catch (Exception ex)
		{
			Error = "compositor: " + ex.Message;
			return false;
		}
	}

	public static Surface Attach(IntPtr hwnd)
	{
		if (!Ready())
		{
			return null;
		}
		try
		{
			IntPtr target;
			((ICompositorDesktopInterop)(object)comp).CreateDesktopWindowTarget(hwnd, false, out target);
			DesktopWindowTarget desktopWindowTarget = (DesktopWindowTarget)Marshal.GetObjectForIUnknown(target);
			Marshal.Release(target);
			Surface surface = new Surface
			{
				Target = desktopWindowTarget
			};
			surface.Root = comp.CreateContainerVisual();
			surface.Back = comp.CreateSpriteVisual();
			surface.Back.Brush = comp.CreateHostBackdropBrush();
			surface.Tint = comp.CreateSpriteVisual();
			surface.Back.RelativeSizeAdjustment = Vector2.One;
			surface.Tint.RelativeSizeAdjustment = Vector2.One;
			surface.Root.Children.InsertAtTop(surface.Back);
			surface.Root.Children.InsertAtTop(surface.Tint);
			surface.Geo = comp.CreateRoundedRectangleGeometry();
			surface.Root.Clip = comp.CreateGeometricClip(surface.Geo);
			desktopWindowTarget.Root = surface.Root;
			return surface;
		}
		catch (Exception ex)
		{
			Error = "attach: " + ex.Message;
			return null;
		}
	}

	public static void Update(Surface s, int w, int h, int r, int tint)
	{
		try
		{
			s.Root.Size = new Vector2(w, h);
			s.Geo.Size = new Vector2(w, h);
			s.Geo.CornerRadius = new Vector2(r, r);
			Color color = Color.FromArgb((byte)((uint)tint >> 24), (byte)(tint & 0xFF), (byte)(((uint)tint >> 8) & 0xFF), (byte)(((uint)tint >> 16) & 0xFF));
			s.Tint.Brush = comp.CreateColorBrush(color);
		}
		catch (Exception ex)
		{
			Error = "update: " + ex.Message;
		}
	}
}
