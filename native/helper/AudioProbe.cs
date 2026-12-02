using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

internal static class AudioProbe
{
	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int GetIdFn(IntPtr self, out IntPtr id);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int ActivateFn(IntPtr self, ref Guid iid, int ctx, IntPtr p, out IntPtr o);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int OpenPsFn(IntPtr self, int access, out IntPtr ps);

	[UnmanagedFunctionPointer(CallingConvention.StdCall)]
	private delegate int PeakFn(IntPtr self, out float p);

	private static T Slot<T>(IntPtr o, int i)
	{
		return Marshal.GetDelegateForFunctionPointer<T>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), i * IntPtr.Size));
	}

	public static object Run()
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object>();
		dictionary["apt"] = Thread.CurrentThread.GetApartmentState().ToString();
		try
		{
			IMMDeviceEnumeratorRaw iMMDeviceEnumeratorRaw = (IMMDeviceEnumeratorRaw)new MMDeviceEnumeratorCo();
			IntPtr device;
			dictionary["defHr"] = iMMDeviceEnumeratorRaw.GetDefaultAudioEndpoint(0, 1, out device).ToString("X8");
			dictionary["dev"] = device != IntPtr.Zero;
			if (device == IntPtr.Zero)
			{
				return dictionary;
			}
			Guid iid = new Guid("D666063F-1587-4E43-81F1-B949E6F76387");
			IntPtr ppv;
			dictionary["qiIMMDevice"] = Marshal.QueryInterface(device, ref iid, out ppv).ToString("X8");
			if (ppv != IntPtr.Zero)
			{
				Marshal.Release(ppv);
			}
			IntPtr id;
			dictionary["getIdHr"] = Slot<GetIdFn>(device, 5)(device, out id).ToString("X8");
			if (id != IntPtr.Zero)
			{
				dictionary["id"] = Marshal.PtrToStringUni(id);
				Marshal.FreeCoTaskMem(id);
			}
			Guid iid2 = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
			IntPtr o;
			dictionary["actMeterHr"] = Slot<ActivateFn>(device, 3)(device, ref iid2, 23, IntPtr.Zero, out o).ToString("X8");
			if (o != IntPtr.Zero)
			{
				float p;
				dictionary["peakHr"] = Slot<PeakFn>(o, 3)(o, out p).ToString("X8");
				dictionary["peak"] = p;
				try
				{
					float peak;
					((IAudioMeterInformation)Marshal.GetObjectForIUnknown(o)).GetPeakValue(out peak);
					dictionary["meterCast"] = "ok";
				}
				catch (Exception ex)
				{
					dictionary["meterCast"] = ex.GetType().Name;
				}
				Marshal.Release(o);
			}
			Guid iid3 = new Guid("5CDBD4E4-6F50-4370-87D1-571FED44322C");
			IntPtr o2;
			dictionary["actVolHr"] = Slot<ActivateFn>(device, 3)(device, ref iid3, 23, IntPtr.Zero, out o2).ToString("X8");
			if (o2 != IntPtr.Zero)
			{
				try
				{
					float level;
					((IAudioEndpointVolume)Marshal.GetObjectForIUnknown(o2)).GetMasterVolumeLevelScalar(out level);
					dictionary["vol"] = level;
				}
				catch (Exception ex2)
				{
					dictionary["volCast"] = ex2.GetType().Name;
				}
				Marshal.Release(o2);
			}
			int[] array = new int[4] { 1, 4, 16, 23 };
			for (int i = 0; i < array.Length; i++)
			{
				int ctx = array[i];
				string[] array2 = new string[3] { "5CDBD4E4-6F50-4370-87D1-571FED44322C", "66E11784-F695-4F28-A505-A7080081A78F", "00000000-0000-0000-C000-000000000046" };
				foreach (string text in array2)
				{
					Guid iid4 = new Guid(text);
					IntPtr o3;
					int num = Slot<ActivateFn>(device, 3)(device, ref iid4, ctx, IntPtr.Zero, out o3);
					dictionary["act_" + text.Substring(0, 4) + "_" + ctx] = num.ToString("X8");
					if (o3 != IntPtr.Zero)
					{
						IntPtr ppv2;
						dictionary["qiVol_" + text.Substring(0, 4) + "_" + ctx] = Marshal.QueryInterface(o3, ref iid3, out ppv2).ToString("X8");
						if (ppv2 != IntPtr.Zero)
						{
							Marshal.Release(ppv2);
						}
						Marshal.Release(o3);
					}
				}
			}
			IntPtr ps;
			dictionary["psHr"] = Slot<OpenPsFn>(device, 4)(device, 0, out ps).ToString("X8");
			if (ps != IntPtr.Zero)
			{
				try
				{
					int count;
					((IPropertyStore)Marshal.GetObjectForIUnknown(ps)).GetCount(out count);
					dictionary["psCount"] = count;
				}
				catch (Exception ex3)
				{
					dictionary["psCast"] = ex3.GetType().Name;
				}
				Marshal.Release(ps);
			}
			IntPtr devices;
			dictionary["colHr"] = iMMDeviceEnumeratorRaw.EnumAudioEndpoints(0, 1, out devices).ToString("X8");
			if (devices != IntPtr.Zero)
			{
				try
				{
					int count2;
					((IMMDeviceCollection)Marshal.GetObjectForIUnknown(devices)).GetCount(out count2);
					dictionary["colN"] = count2;
				}
				catch (Exception ex4)
				{
					dictionary["colCast"] = ex4.GetType().Name;
				}
				Marshal.Release(devices);
			}
			try
			{
				IMMDevice iMMDevice = (IMMDevice)Marshal.GetObjectForIUnknown(device);
				dictionary["devCast"] = "ok";
			}
			catch (Exception ex5)
			{
				dictionary["devCast"] = ex5.GetType().Name;
			}
			Marshal.Release(device);
		}
		catch (Exception ex6)
		{
			dictionary["ex"] = ex6.GetType().Name + ": " + ex6.Message;
		}
		return dictionary;
	}
}
