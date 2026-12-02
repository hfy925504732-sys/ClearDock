using System.Runtime.InteropServices;

[ComImport]
[Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPropertyStore
{
	[PreserveSig]
	int GetCount(out int count);

	[PreserveSig]
	int GetAt(int index, out N.PROPERTYKEY key);

	[PreserveSig]
	int GetValue(ref N.PROPERTYKEY key, out N.PROPVARIANT value);

	[PreserveSig]
	int SetValue(ref N.PROPERTYKEY key, ref N.PROPVARIANT value);

	[PreserveSig]
	int Commit();
}
