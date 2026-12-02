using System.Runtime.InteropServices;

[ComImport]
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioMeterInformation
{
	[PreserveSig]
	int GetPeakValue(out float peak);

	[PreserveSig]
	int GetMeteringChannelCount(out uint count);

	[PreserveSig]
	int GetChannelsPeakValues(uint count, [Out][MarshalAs(UnmanagedType.LPArray)] float[] values);

	[PreserveSig]
	int QueryHardwareSupport(out uint mask);
}
