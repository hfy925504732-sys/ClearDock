using System;

public static class FxGeom
{
	public static int[] RestoreRect(int[] rcNormal, bool toMax, int[] work, int[] mon, int[] cached, int border)
	{
		int[] array;
		if (toMax)
		{
			array = new int[4]
			{
				work[0],
				work[1],
				work[2],
				work[3]
			};
		}
		else
		{
			int num = work[0] - mon[0];
			int num2 = work[1] - mon[1];
			array = new int[4]
			{
				rcNormal[0] + num,
				rcNormal[1] + num2,
				rcNormal[2] + num,
				rcNormal[3] + num2
			};
		}
		if (cached != null && cached.Length == 4)
		{
			int num3 = 26;
			bool num4 = Math.Abs(cached[2] - cached[0] - (array[2] - array[0])) <= num3 && Math.Abs(cached[3] - cached[1] - (array[3] - array[1])) <= num3;
			bool flag = Math.Abs(cached[0] - array[0]) <= num3 && Math.Abs(cached[1] - array[1]) <= num3;
			if (num4 & flag)
			{
				return cached;
			}
		}
		if (!toMax)
		{
			int num5 = Math.Max(0, border);
			return new int[4]
			{
				array[0] + num5,
				array[1],
				array[2] - num5,
				array[3] - num5
			};
		}
		return array;
	}
}
