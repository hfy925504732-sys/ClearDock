using System;
using System.Runtime.InteropServices;

[ComImport]
[Guid("66E11784-F695-4F28-A505-A7080081A78F")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioEndpointVolume
{
	[PreserveSig]
	int RegisterControlChangeNotify(IntPtr notify);

	[PreserveSig]
	int UnregisterControlChangeNotify(IntPtr notify);

	[PreserveSig]
	int GetChannelCount(out uint count);

	[PreserveSig]
	int SetMasterVolumeLevel(float levelDB, ref Guid ctx);

	[PreserveSig]
	int SetMasterVolumeLevelScalar(float level, ref Guid ctx);

	[PreserveSig]
	int GetMasterVolumeLevel(out float levelDB);

	[PreserveSig]
	int GetMasterVolumeLevelScalar(out float level);

	[PreserveSig]
	int SetChannelVolumeLevel(uint ch, float levelDB, ref Guid ctx);

	[PreserveSig]
	int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);

	[PreserveSig]
	int GetChannelVolumeLevel(uint ch, out float levelDB);

	[PreserveSig]
	int GetChannelVolumeLevelScalar(uint ch, out float level);

	[PreserveSig]
	int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);

	[PreserveSig]
	int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);

	[PreserveSig]
	int GetVolumeStepInfo(out uint step, out uint count);

	[PreserveSig]
	int VolumeStepUp(ref Guid ctx);

	[PreserveSig]
	int VolumeStepDown(ref Guid ctx);

	[PreserveSig]
	int QueryHardwareSupport(out uint mask);

	[PreserveSig]
	int GetVolumeRange(out float min, out float max, out float inc);
}
