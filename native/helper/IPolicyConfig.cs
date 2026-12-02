using System;
using System.Runtime.InteropServices;

[ComImport]
[Guid("F8679F50-850A-41CF-9C72-430F290290C8")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPolicyConfig
{
	[PreserveSig]
	int GetMixFormat(IntPtr a, IntPtr b);

	[PreserveSig]
	int GetDeviceFormat(IntPtr a, int b, IntPtr c);

	[PreserveSig]
	int ResetDeviceFormat(IntPtr a);

	[PreserveSig]
	int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);

	[PreserveSig]
	int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);

	[PreserveSig]
	int SetProcessingPeriod(IntPtr a, IntPtr b);

	[PreserveSig]
	int GetShareMode(IntPtr a, IntPtr b);

	[PreserveSig]
	int SetShareMode(IntPtr a, IntPtr b);

	[PreserveSig]
	int GetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);

	[PreserveSig]
	int SetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);

	[PreserveSig]
	int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);

	[PreserveSig]
	int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string id, int visible);
}
