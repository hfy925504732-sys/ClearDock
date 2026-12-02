public static class FsRule
{
	public const long WS_CAPTION = 12582912L;

	public const long WS_THICKFRAME = 262144L;

	public static bool IsFullscreen(int wl, int wt, int wr, int wb, int cl, int ct, int cr, int cb, int ml, int mt, int mr, int mb, bool zoomed, long style)
	{
		bool num = wl <= ml && wt <= mt && wr >= mr && wb >= mb;
		bool flag = cl <= ml && ct <= mt && cr >= mr && cb >= mb;
		if (!num || !flag)
		{
			return false;
		}
		bool flag2 = (style & 0xC00000) == 12582912 || (style & 0x40000) != 0;
		if (zoomed & flag2)
		{
			return false;
		}
		return true;
	}
}
