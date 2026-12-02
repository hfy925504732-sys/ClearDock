using System;
using System.Runtime.InteropServices;

[ComImport]
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceEnumeratorRaw
{
	[PreserveSig]
	int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);

	[PreserveSig]
	int GetDefaultAudioEndpoint(int dataFlow, int role, out IntPtr device);

	[PreserveSig]
	int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IntPtr device);
}
