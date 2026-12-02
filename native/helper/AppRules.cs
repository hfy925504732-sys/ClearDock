using System;
using System.Collections.Generic;

public static class AppRules
{
	public sealed class PidPathCache
	{
		private struct E
		{
			public long created;

			public string path;
		}

		private readonly Dictionary<uint, E> m = new Dictionary<uint, E>();

		public int Queries;

		public string Get(uint pid, long created, Func<string> query)
		{
			lock (m)
			{
				E value;
				if (created != 0L && m.TryGetValue(pid, out value) && value.created == created)
				{
					return value.path;
				}
			}
			Queries++;
			string text = query() ?? "";
			if (text.Length == 0 || created == 0L)
			{
				return text;
			}
			lock (m)
			{
				if (m.Count > 4000)
				{
					m.Clear();
				}
				m[pid] = new E
				{
					created = created,
					path = text
				};
				return text;
			}
		}
	}

	public static readonly HashSet<string> Noise = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
	{
		"explorer", "shellexperiencehost", "startmenuexperiencehost", "searchhost", "searchapp", "textinputhost", "applicationframehost", "systemsettings", "lockapp", "widgets",
		"widgetservice", "glassbar", "cleardock", "electron", "wallpaperservice32", "webviewhost", "msedgewebview2", "nvcontainer", "securityhealthsystray", "ctfmon",
		"dwm", "gbhelper", "smtc-helper", "phoneexperiencehost", "crossdeviceresume", "officeclicktorun", "officec2rclient", "appvshnotify", "conhost", "openconsole",
		"backgroundtaskhost", "runtimebroker", "dllhost", "taskhostw", "sihost", "tabtip", "nvdisplay.container"
	};

	private static readonly string[] BgStemParts = new string[19]
	{
		"update", "updater", "upgrade", "crashpad", "crashreport", "crash_handler", "crashhandler", "bugreport", "elevation_service", "installer",
		"uninst", "setup", "service", "svc", "daemon", "notification_helper", "pushhelper", "helper_service", "agent"
	};

	private static readonly string[] BgDescParts = new string[12]
	{
		"updater", "update service", "update", "crash", "installer", "setup", "service", "更新", "升级", "安装",
		"服务", "崩溃"
	};

	private static readonly HashSet<string> NotBackground = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "wechat", "weixin", "qq", "thunder", "steam", "wegame", "onedrive", "everything", "snipaste", "cloudmusic" };

	public const long WS_EX_TOOLWINDOW = 128L;

	public const long WS_EX_APPWINDOW = 262144L;

	public const long WS_EX_NOACTIVATE = 134217728L;

	private static readonly HashSet<string> NoListClass = new HashSet<string>(StringComparer.Ordinal) { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow", "PseudoConsoleWindow" };

	public static string Stem(string pathOrImage)
	{
		if (string.IsNullOrEmpty(pathOrImage))
		{
			return "";
		}
		string text = pathOrImage.Substring(Math.Max(pathOrImage.LastIndexOf('\\'), pathOrImage.LastIndexOf('/')) + 1);
		int num = text.LastIndexOf('.');
		return ((num > 0) ? text.Substring(0, num) : text).ToLowerInvariant();
	}

	public static bool PathMatchesImage(string path, string image)
	{
		if (string.IsNullOrEmpty(path) || string.IsNullOrEmpty(image))
		{
			return false;
		}
		return string.Equals(Stem(path), Stem(image), StringComparison.OrdinalIgnoreCase);
	}

	public static string Resolve(string queriedPath, string image, string hintPath, out bool guess)
	{
		guess = false;
		if (queriedPath.Length > 0 && (image.Length == 0 || PathMatchesImage(queriedPath, image)))
		{
			return queriedPath;
		}
		if (image.Length > 0 && hintPath.Length > 0 && PathMatchesImage(hintPath, image))
		{
			guess = true;
			return hintPath;
		}
		return "";
	}

	public static bool IsBackgroundExe(string stem, string description)
	{
		stem = (stem ?? "").ToLowerInvariant();
		string text = (description ?? "").ToLowerInvariant();
		if (NotBackground.Contains(stem))
		{
			return false;
		}
		string[] bgStemParts = BgStemParts;
		foreach (string value in bgStemParts)
		{
			if (stem.Contains(value))
			{
				return true;
			}
		}
		bgStemParts = BgDescParts;
		foreach (string value2 in bgStemParts)
		{
			if (text.Contains(value2))
			{
				return true;
			}
		}
		return false;
	}

	public static bool IsListable(bool visible, bool cloaked, bool owned, long exStyle, int titleLen, string cls, int w, int h)
	{
		if (!visible | cloaked)
		{
			return false;
		}
		bool flag = (exStyle & 0x40000) != 0;
		if ((exStyle & 0x80) != 0L && !flag)
		{
			return false;
		}
		if ((exStyle & 0x8000000) != 0L && !flag)
		{
			return false;
		}
		if (owned && !flag)
		{
			return false;
		}
		if (titleLen == 0)
		{
			return false;
		}
		if (NoListClass.Contains(cls ?? ""))
		{
			return false;
		}
		if (w < 40 || h < 24)
		{
			return false;
		}
		return true;
	}

	public static bool AttributeToParent(string stem, string parentStem)
	{
		if (stem == "steamwebhelper" && parentStem == "steam")
		{
			return true;
		}
		return false;
	}

	public static bool IsTrayCandidate(bool known, bool inRegistry, bool ownsTopWindow, bool background, bool sameSession, bool underWindows)
	{
		if (!sameSession | underWindows | background)
		{
			return false;
		}
		if (!known && !inRegistry)
		{
			return false;
		}
		return ownsTopWindow;
	}

	public static bool OwnerMatches(string expectedExe, string actualPath, string actualImage)
	{
		if (string.IsNullOrEmpty(expectedExe))
		{
			return true;
		}
		if (!string.IsNullOrEmpty(actualPath))
		{
			return string.Equals(actualPath, expectedExe, StringComparison.OrdinalIgnoreCase);
		}
		if (!string.IsNullOrEmpty(actualImage))
		{
			return PathMatchesImage(expectedExe, actualImage);
		}
		return false;
	}

	public static string MethodKey(string exe)
	{
		return (exe ?? "").Trim().ToLowerInvariant();
	}

	public static bool LaunchVerified(bool started, bool windowOfExeSeen)
	{
		return started & windowOfExeSeen;
	}
}
