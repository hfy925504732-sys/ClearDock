using System;
using System.Collections.Generic;
using System.Threading;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

internal static class Toasts
{
	private static Thread th;

	private static volatile bool on;

	private static string status = "off";

	private static readonly HashSet<uint> seen = new HashSet<uint>();

	public static int Reported;

	public static object Start()
	{
		if (on)
		{
			return Status();
		}
		on = true;
		th = new Thread(Run)
		{
			IsBackground = true,
			Name = "toasts"
		};
		th.SetApartmentState(ApartmentState.STA);
		th.Start();
		return new Dictionary<string, object>
		{
			{ "ok", true },
			{ "status", "starting" }
		};
	}

	public static object Stop()
	{
		on = false;
		status = "off";
		return Status();
	}

	public static Dictionary<string, object> Status()
	{
		return new Dictionary<string, object>
		{
			{ "status", status },
			{ "reported", Reported }
		};
	}

	private static void Run()
	{
		UserNotificationListener current;
		try
		{
				current = UserNotificationListener.Current;
				UserNotificationListenerAccessStatus result = LiveWatch.Await(current.RequestAccessAsync(), 5000);
				status = result.ToString();
				Console.Error.WriteLine("[attn] toast listener access: " + result.ToString() + ((result == UserNotificationListenerAccessStatus.Allowed) ? "" : " (Windows 设置 → 隐私 → 通知 可开启) — toast-only apps will not light up"));
				if (result != UserNotificationListenerAccessStatus.Allowed)
				{
					on = false;
					return;
				}
			}
			catch (Exception ex)
			{
				status = "unavailable";
				on = false;
				Console.Error.WriteLine("[attn] toast listener unavailable for this desktop app: " + ex.GetType().Name + " 0x" + ex.HResult.ToString("X8"));
				return;
			}
			bool flag = true;
			while (on)
			{
				try
				{
					IReadOnlyList<UserNotification> result2 = LiveWatch.Await(current.GetNotificationsAsync(NotificationKinds.Toast), 5000);
				HashSet<uint> hashSet = new HashSet<uint>();
				foreach (UserNotification item in result2)
				{
					hashSet.Add(item.Id);
					if (!flag && !seen.Contains(item.Id))
					{
						string value = "";
						string value2 = "";
						try
						{
							value = item.AppInfo.AppUserModelId ?? "";
						}
						catch
						{
						}
						try
						{
							value2 = item.AppInfo.DisplayInfo.DisplayName ?? "";
						}
						catch
						{
						}
						Interlocked.Increment(ref Reported);
						Program.Send(new Dictionary<string, object>
						{
							{ "ev", "attn" },
							{
								"d",
								new Dictionary<string, object>
								{
									{ "kind", "toast" },
									{ "aumid", value },
									{ "name", value2 }
								}
							}
						});
					}
				}
				seen.Clear();
				seen.UnionWith(hashSet);
				flag = false;
			}
			catch (Exception ex2)
			{
				status = "error";
				Console.Error.WriteLine("[attn] toast poll error 0x" + ex2.HResult.ToString("X8"));
				Thread.Sleep(10000);
			}
			Thread.Sleep(2000);
		}
	}
}
