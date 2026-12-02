using System;
using System.Runtime.InteropServices;

internal sealed class IMMDevice : IDisposable
{
	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int ActivateFn(IntPtr self, ref Guid iid, int ctx, IntPtr a, out IntPtr o);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int OpenPsFn(IntPtr self, int access, out IntPtr ps);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int GetIdFn(IntPtr self, out IntPtr id);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int GetStateFn(IntPtr self, out int st);

	private IntPtr p;

	private IMMDevice(IntPtr p)
	{
		this.p = p;
	}

	public static IMMDevice Wrap(IntPtr p)
	{
		if (!(p == IntPtr.Zero))
		{
			return new IMMDevice(p);
		}
		return null;
	}

	private T Slot<T>(int i)
	{
		return Marshal.GetDelegateForFunctionPointer<T>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(p), i * IntPtr.Size));
	}

	private static object Obj(IntPtr x)
	{
		if (x == IntPtr.Zero)
		{
			return null;
		}
		try
		{
			return Marshal.GetObjectForIUnknown(x);
		}
		finally
		{
			Marshal.Release(x);
		}
	}

	public int Activate(ref Guid iid, int clsCtx, IntPtr a, out object iface)
	{
		IntPtr o;
		int num = Slot<ActivateFn>(3)(p, ref iid, clsCtx, a, out o);
		iface = ((num == 0) ? Obj(o) : null);
		return num;
	}

	public int OpenPropertyStore(int access, out IPropertyStore store)
	{
		IntPtr ps;
		int num = Slot<OpenPsFn>(4)(p, access, out ps);
		store = ((num == 0) ? ((IPropertyStore)Obj(ps)) : null);
		return num;
	}

	public int GetId(out string id)
	{
		IntPtr id2;
		int result = Slot<GetIdFn>(5)(p, out id2);
		id = null;
		if (id2 != IntPtr.Zero)
		{
			id = Marshal.PtrToStringUni(id2);
			Marshal.FreeCoTaskMem(id2);
		}
		return result;
	}

	public int GetState(out int st)
	{
		return Slot<GetStateFn>(6)(p, out st);
	}

	public void Dispose()
	{
		if (p != IntPtr.Zero)
		{
			Marshal.Release(p);
			p = IntPtr.Zero;
		}
	}

	~IMMDevice()
	{
	}
}
