using System;
using System.Collections.Generic;
using System.Data.OleDb;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using Windows.Devices.Radios;

internal static class ExtraOps
{
	// 1. Windows Search OLE DB 原生查询（毫秒级、零内存）
	public static object SearchQuery(string query, int limit)
	{
		var items = new List<Dictionary<string, object>>();
		if (string.IsNullOrWhiteSpace(query)) return new Dictionary<string, object> { { "ok", true }, { "items", items } };
		int top = Math.Max(1, Math.Min(60, limit <= 0 ? 24 : limit));
		string safe = query.Trim().Replace("'", "''").Replace("%", "").Replace("_", "[_]");
		try
		{
			using (var conn = new OleDbConnection("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';"))
			{
				conn.Open();
				string sql = "SELECT TOP " + top + " System.ItemPathDisplay, System.ItemName, System.Size, System.DateModified, System.ItemType FROM SystemIndex WHERE System.ItemName LIKE '%" + safe + "%' ORDER BY System.DateModified DESC";
				using (var cmd = new OleDbCommand(sql, conn))
				{
					cmd.CommandTimeout = 3;
					using (var rd = cmd.ExecuteReader())
					{
						while (rd != null && rd.Read())
						{
							string path = rd.IsDBNull(0) ? "" : Convert.ToString(rd.GetValue(0));
							if (string.IsNullOrEmpty(path) || path.StartsWith("iehistory:", StringComparison.OrdinalIgnoreCase) || path.StartsWith("mapi", StringComparison.OrdinalIgnoreCase)) continue;
							string name = rd.IsDBNull(1) ? Path.GetFileName(path) : Convert.ToString(rd.GetValue(1));
							long size = 0;
							try { if (!rd.IsDBNull(2)) size = Convert.ToInt64(rd.GetValue(2)); } catch { }
							long mtime = 0;
							try { if (!rd.IsDBNull(3)) mtime = new DateTimeOffset(Convert.ToDateTime(rd.GetValue(3))).ToUnixTimeMilliseconds(); } catch { }
							string type = rd.IsDBNull(4) ? "" : Convert.ToString(rd.GetValue(4));
							bool isDir = string.Equals(type, "Directory", StringComparison.OrdinalIgnoreCase)
								|| string.Equals(type, ".Directory", StringComparison.OrdinalIgnoreCase)
								|| Directory.Exists(path);
							items.Add(new Dictionary<string, object> {
								{ "path", path },
								{ "name", name },
								{ "size", size },
								{ "mtime", mtime },
								{ "isDir", isDir }
							});
						}
					}
				}
			}
			return new Dictionary<string, object> { { "ok", true }, { "items", items } };
		}
		catch (Exception ex)
		{
			return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message }, { "items", items } };
		}
	}

	// 2. Restart Manager 查下载占用进程 + 读取浏览器 History 估算进度
	[StructLayout(LayoutKind.Sequential)]
	struct RM_UNIQUE_PROCESS { public int dwProcessId; public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime; }
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct RM_PROCESS_INFO
	{
		public RM_UNIQUE_PROCESS Process;
		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string strAppName;
		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string strServiceShortName;
		public int ApplicationType;
		public uint AppStatus;
		public uint TSSessionId;
		[MarshalAs(UnmanagedType.Bool)] public bool bRestartable;
	}
	[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, string strSessionKey);
	[DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint pSessionHandle);
	[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint pSessionHandle, uint nFiles, string[] rgsFilenames, uint nApplications, IntPtr rgApplications, uint nServices, string[] rgsServiceNames);
	[DllImport("rstrtmgr.dll")] static extern int RmGetList(uint dwSessionHandle, out uint pnProcInfoNeeded, ref uint pnProcInfo, [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint lpdwRebootReasons);

	public static object DownloadInfo(string filePath)
	{
		var res = new Dictionary<string, object> {
			{ "ok", false }, { "appName", "" }, { "exe", "" }, { "icon", "" }, { "pid", 0 }, { "totalBytes", -1L }, { "receivedBytes", -1L }
		};
		if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath)) return res;
		uint handle;
		if (RmStartSession(out handle, 0, Guid.NewGuid().ToString("N")) == 0)
		{
			try
			{
				if (RmRegisterResources(handle, 1, new[] { filePath }, 0, IntPtr.Zero, 0, null) == 0)
				{
					uint needed = 0, count = 0, reason = 0;
					int r = RmGetList(handle, out needed, ref count, null, ref reason);
					if (r == 234 && needed > 0)
					{
						var infos = new RM_PROCESS_INFO[needed];
						count = needed;
						if (RmGetList(handle, out needed, ref count, infos, ref reason) == 0 && count > 0)
						{
							var p = infos[0];
							int pid = p.Process.dwProcessId;
							string exe = "";
							try { exe = Apps.PathOf((uint)pid) ?? ""; } catch { }
							string appName = !string.IsNullOrEmpty(p.strAppName) ? p.strAppName : (string.IsNullOrEmpty(exe) ? "" : Path.GetFileNameWithoutExtension(exe));
							string icon = !string.IsNullOrEmpty(exe) ? NativeOps.GetIconPng(exe) : "";
							res["ok"] = true;
							res["pid"] = pid;
							res["appName"] = appName;
							res["exe"] = exe;
							res["icon"] = icon;
						}
					}
				}
			}
			finally { RmEndSession(handle); }
		}
		try
		{
			var fi = new FileInfo(filePath);
			res["receivedBytes"] = fi.Length;
			// 通过系统自带 winsqlite3.dll 只读查询 Chrome / Edge / Brave 的 History 数据库，精准拿到 total_bytes 与真实目标文件名
			long total;
			long sqlReceived;
			string targetName;
			if (ProbeBrowserDownloadSqlite(filePath, fi.Length, out total, out sqlReceived, out targetName))
			{
				if (total > 0) res["totalBytes"] = total;
				if (sqlReceived > fi.Length) res["receivedBytes"] = sqlReceived;
				if (!string.IsNullOrEmpty(targetName)) res["targetName"] = targetName;
			}
		}
		catch { }
		return res;
	}

	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern int sqlite3_open_v2(byte[] filename, out IntPtr ppDb, int flags, IntPtr zVfs);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern int sqlite3_close(IntPtr db);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern int sqlite3_prepare_v2(IntPtr db, byte[] zSql, int nByte, out IntPtr ppStmt, IntPtr pzTail);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern int sqlite3_step(IntPtr stmt);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern int sqlite3_finalize(IntPtr stmt);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern long sqlite3_column_int64(IntPtr stmt, int iCol);
	[DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
	static extern IntPtr sqlite3_column_text(IntPtr stmt, int iCol);

	static string PtrToUtf8(IntPtr p)
	{
		if (p == IntPtr.Zero) return "";
		int len = 0;
		while (Marshal.ReadByte(p, len) != 0 && len < 4096) len++;
		if (len == 0) return "";
		byte[] buf = new byte[len];
		Marshal.Copy(p, buf, 0, len);
		return Encoding.UTF8.GetString(buf);
	}

	static void SafeCopyShared(string src, string dst)
	{
		using (var fsIn = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
		using (var fsOut = new FileStream(dst, FileMode.Create, FileAccess.Write, FileShare.None))
		{
			fsIn.CopyTo(fsOut);
		}
	}

	static bool ProbeBrowserDownloadSqlite(string filePath, long currentLen, out long outTotal, out long outReceived, out string outTargetName)
	{
		outTotal = -1; outReceived = -1; outTargetName = "";
		string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
		string[] userDataRoots = new[] {
			Path.Combine(local, @"Google\Chrome\User Data"),
			Path.Combine(local, @"Microsoft\Edge\User Data"),
			Path.Combine(local, @"BraveSoftware\Brave-Browser\User Data"),
			Path.Combine(local, @"Quark\User Data"),
			Path.Combine(local, @"Vivaldi\User Data")
		};
		var histDbs = new List<string>();
		foreach (string root in userDataRoots)
		{
			if (!Directory.Exists(root)) continue;
			try
			{
				foreach (string sub in Directory.GetDirectories(root))
				{
					string h = Path.Combine(sub, "History");
					if (File.Exists(h)) histDbs.Add(h);
				}
			}
			catch { }
		}
		string fileName = Path.GetFileName(filePath);
		string fullNorm = Path.GetFullPath(filePath);
		long nowChromeUs = DateTime.UtcNow.ToFileTimeUtc() / 10L;
		byte[] sqlBytes = Encoding.UTF8.GetBytes("SELECT current_path, target_path, received_bytes, total_bytes, state, start_time FROM downloads ORDER BY start_time DESC LIMIT 20;\0");

		foreach (string dbPath in histDbs)
		{
			string tag = "cd_hist_" + Guid.NewGuid().ToString("N");
			string tmpDb = Path.Combine(Path.GetTempPath(), tag + ".db");
			string tmpWal = tmpDb + "-wal";
			string tmpShm = tmpDb + "-shm";
			string tmpJrn = tmpDb + "-journal";
			IntPtr db = IntPtr.Zero, stmt = IntPtr.Zero;
			try
			{
				SafeCopyShared(dbPath, tmpDb);
				if (File.Exists(dbPath + "-wal")) { try { SafeCopyShared(dbPath + "-wal", tmpWal); } catch { } }
				if (File.Exists(dbPath + "-shm")) { try { SafeCopyShared(dbPath + "-shm", tmpShm); } catch { } }
				if (File.Exists(dbPath + "-journal")) { try { SafeCopyShared(dbPath + "-journal", tmpJrn); } catch { } }

				byte[] pathUtf8 = Encoding.UTF8.GetBytes(tmpDb + "\0");
				// 使用 SQLITE_OPEN_READWRITE (2) 打开临时副本，确保存在 Chrome hot-journal 时 SQLite 能自动恢复并正常读取
				if (sqlite3_open_v2(pathUtf8, out db, 2, IntPtr.Zero) != 0 || db == IntPtr.Zero) continue;
				if (sqlite3_prepare_v2(db, sqlBytes, -1, out stmt, IntPtr.Zero) != 0 || stmt == IntPtr.Zero) continue;

				long fallbackTotal = -1, fallbackRecv = -1;
				string fallbackTarget = "";

				while (sqlite3_step(stmt) == 100) // SQLITE_ROW
				{
					string curPath = PtrToUtf8(sqlite3_column_text(stmt, 0));
					string tgtPath = PtrToUtf8(sqlite3_column_text(stmt, 1));
					long recv = sqlite3_column_int64(stmt, 2);
					long total = sqlite3_column_int64(stmt, 3);
					long state = sqlite3_column_int64(stmt, 4);

					bool match = (!string.IsNullOrEmpty(curPath) && (
						string.Equals(curPath, fullNorm, StringComparison.OrdinalIgnoreCase) ||
						string.Equals(Path.GetFileName(curPath), fileName, StringComparison.OrdinalIgnoreCase)))
						|| (!string.IsNullOrEmpty(tgtPath) && string.Equals(Path.GetFileName(tgtPath), fileName, StringComparison.OrdinalIgnoreCase));

					if (match)
					{
						if (total > 0) outTotal = total;
						if (recv > 0) outReceived = recv;
						if (!string.IsNullOrEmpty(tgtPath)) outTargetName = Path.GetFileName(tgtPath);
						if (outTotal > 0 || !string.IsNullOrEmpty(outTargetName)) return true;
					}
					// 未精确匹配路径时，取最新一条 state == 0（进行中）且 total_bytes >= 当前文件大小的记录兜底
					if (fallbackTotal < 0 && state == 0 && total > 0 && total >= currentLen)
					{
						fallbackTotal = total; fallbackRecv = recv;
						if (!string.IsNullOrEmpty(tgtPath)) fallbackTarget = Path.GetFileName(tgtPath);
					}
				}
				if (fallbackTotal > 0)
				{
					outTotal = fallbackTotal; outReceived = fallbackRecv; outTargetName = fallbackTarget;
					return true;
				}
			}
			catch { }
			finally
			{
				if (stmt != IntPtr.Zero) { try { sqlite3_finalize(stmt); } catch { } }
				if (db != IntPtr.Zero) { try { sqlite3_close(db); } catch { } }
				try { if (File.Exists(tmpDb)) File.Delete(tmpDb); } catch { }
				try { if (File.Exists(tmpWal)) File.Delete(tmpWal); } catch { }
				try { if (File.Exists(tmpShm)) File.Delete(tmpShm); } catch { }
				try { if (File.Exists(tmpJrn)) File.Delete(tmpJrn); } catch { }
			}
		}
		return false;
	}

	// 3. 查询文件关联的「打开方式」程序列表
	public static object FileOpenWith(string filePath)
	{
		var items = new List<Dictionary<string, object>>();
		string ext = Path.GetExtension(filePath ?? "").ToLowerInvariant();
		if (string.IsNullOrEmpty(ext)) return new Dictionary<string, object> { { "ok", true }, { "items", items } };
		var seenExe = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		var progIds = new List<string>();
		try
		{
			using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\" + ext + @"\UserChoice"))
				if (k != null) { string p = Convert.ToString(k.GetValue("ProgId") ?? ""); if (p.Length > 0) progIds.Add(p); }
			using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\" + ext + @"\OpenWithProgids"))
				if (k != null) foreach (string p in k.GetValueNames()) if (p.Length > 0) progIds.Add(p);
			using (var k = Registry.ClassesRoot.OpenSubKey(ext + @"\OpenWithProgids"))
				if (k != null) foreach (string p in k.GetValueNames()) if (p.Length > 0) progIds.Add(p);
			using (var k = Registry.ClassesRoot.OpenSubKey(ext))
				if (k != null) { string p = Convert.ToString(k.GetValue("") ?? ""); if (p.Length > 0) progIds.Add(p); }

			foreach (string pid in progIds)
			{
				if (items.Count >= 8) break;
				string cmd = ReadCommandForProgId(pid);
				string exe = ExtractExePath(cmd);
				if (string.IsNullOrEmpty(exe) || !File.Exists(exe) || !seenExe.Add(exe)) continue;
				string name = FriendlyAppName(exe);
				items.Add(new Dictionary<string, object> {
					{ "name", name },
					{ "exe", exe },
					{ "icon", NativeOps.GetIconPng(exe) }
				});
			}
			// 补充 OpenWithList 中的 exe 名
			using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\" + ext + @"\OpenWithList"))
			{
				if (k != null)
				{
					foreach (string vn in k.GetValueNames())
					{
						if (items.Count >= 8 || vn == "MRUList") continue;
						string exeName = Convert.ToString(k.GetValue(vn) ?? "");
						if (!exeName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) continue;
						string cmd = ReadCommandForApp(exeName);
						string exe = ExtractExePath(cmd);
						if (string.IsNullOrEmpty(exe) || !File.Exists(exe) || !seenExe.Add(exe)) continue;
						items.Add(new Dictionary<string, object> {
							{ "name", FriendlyAppName(exe) },
							{ "exe", exe },
							{ "icon", NativeOps.GetIconPng(exe) }
						});
					}
				}
			}
		}
		catch { }
		return new Dictionary<string, object> { { "ok", true }, { "items", items } };
	}

	static string ReadCommandForProgId(string progId)
	{
		using (var k = Registry.ClassesRoot.OpenSubKey(progId + @"\shell\open\command"))
			if (k != null) return Convert.ToString(k.GetValue("") ?? "");
		return "";
	}

	static string ReadCommandForApp(string exeName)
	{
		using (var k = Registry.ClassesRoot.OpenSubKey(@"Applications\" + exeName + @"\shell\open\command"))
			if (k != null) return Convert.ToString(k.GetValue("") ?? "");
		using (var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exeName))
			if (k != null) return Convert.ToString(k.GetValue("") ?? "");
		return "";
	}

	static string ExtractExePath(string cmd)
	{
		if (string.IsNullOrWhiteSpace(cmd)) return "";
		cmd = Environment.ExpandEnvironmentVariables(cmd.Trim());
		if (cmd.StartsWith("\""))
		{
			int end = cmd.IndexOf('"', 1);
			if (end > 1) return cmd.Substring(1, end - 1);
		}
		int exeIdx = cmd.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
		if (exeIdx > 0) return cmd.Substring(0, exeIdx + 4).Trim('"');
		return "";
	}

	static string FriendlyAppName(string exe)
	{
		try
		{
			var vi = FileVersionInfo.GetVersionInfo(exe);
			if (!string.IsNullOrWhiteSpace(vi.FileDescription)) return vi.FileDescription.Trim();
			if (!string.IsNullOrWhiteSpace(vi.ProductName)) return vi.ProductName.Trim();
		}
		catch { }
		return Path.GetFileNameWithoutExtension(exe);
	}

	// 4. 硬件快捷控制（Wi-Fi / 蓝牙 / 麦克风）
	public static object HardwareStatus()
	{
		bool? wifi = null, bt = null;
		string wifiName = "", btName = "";
		try
		{
			var radios = LiveWatch.Await(Radio.GetRadiosAsync(), 3000);
			foreach (var r in radios)
			{
				if (r.Kind == RadioKind.WiFi) { wifi = r.State == RadioState.On; wifiName = r.Name; }
				else if (r.Kind == RadioKind.Bluetooth) { bt = r.State == RadioState.On; btName = r.Name; }
			}
		}
		catch { }
		bool? micMuted = null;
		try { micMuted = LiveWatch.MicMuted(); } catch { }
		return new Dictionary<string, object> {
			{ "ok", true },
			{ "wifi", wifi.HasValue ? (object)wifi.Value : null },
			{ "wifiName", wifiName },
			{ "bt", bt.HasValue ? (object)bt.Value : null },
			{ "btName", btName },
			{ "micMuted", micMuted.HasValue ? (object)micMuted.Value : null }
		};
	}

	public static object SetRadio(RadioKind kind, object desired)
	{
		try
		{
			var access = LiveWatch.Await(Radio.RequestAccessAsync(), 3000);
			if (access != RadioAccessStatus.Allowed)
				return new Dictionary<string, object> { { "ok", false }, { "error", "access-" + access } };
			var radios = LiveWatch.Await(Radio.GetRadiosAsync(), 3000);
			foreach (var r in radios)
			{
				if (r.Kind != kind) continue;
				bool targetOn = desired == null ? (r.State != RadioState.On) : Convert.ToBoolean(desired);
				var res = LiveWatch.Await(r.SetStateAsync(targetOn ? RadioState.On : RadioState.Off), 3000);
				return new Dictionary<string, object> { { "ok", res == RadioAccessStatus.Allowed }, { "on", targetOn }, { "state", res.ToString() } };
			}
			return new Dictionary<string, object> { { "ok", false }, { "error", "not-found" } };
		}
		catch (Exception ex) { return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } }; }
	}

	// 5. 原生应用目录扫描（替代 app-catalog.js 的 PowerShell）
	public static object CatalogScan()
	{
		var uninstall = new List<Dictionary<string, object>>();
		string[] roots = new[] {
			@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
			@"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
		};
		ScanUninstallHive(Registry.LocalMachine, roots[0], uninstall);
		ScanUninstallHive(Registry.LocalMachine, roots[1], uninstall);
		ScanUninstallHive(Registry.CurrentUser, roots[0], uninstall);

		var store = new List<Dictionary<string, object>>();
		try
		{
			Type t = Type.GetTypeFromProgID("Shell.Application");
			if (t != null)
			{
				dynamic shell = Activator.CreateInstance(t);
				dynamic folder = shell.NameSpace("shell:AppsFolder");
				if (folder != null)
				{
					foreach (dynamic item in folder.Items())
					{
						try
						{
							string name = Convert.ToString(item.Name ?? "");
							string path = Convert.ToString(item.Path ?? "");
							if (!string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(path))
								store.Add(new Dictionary<string, object> { { "Name", name }, { "AppID", path } });
						}
						catch { }
					}
				}
			}
		}
		catch { }

		return new Dictionary<string, object> { { "ok", true }, { "uninstall", uninstall }, { "store", store } };
	}

	static void ScanUninstallHive(RegistryKey hive, string subPath, List<Dictionary<string, object>> list)
	{
		try
		{
			using (var root = hive.OpenSubKey(subPath))
			{
				if (root == null) return;
				foreach (string name in root.GetSubKeyNames())
				{
					try
					{
						using (var k = root.OpenSubKey(name))
						{
							if (k == null) continue;
							string dn = Convert.ToString(k.GetValue("DisplayName") ?? "").Trim();
							if (dn.Length == 0) continue;
							object sc = k.GetValue("SystemComponent");
							if (sc != null && Convert.ToInt32(sc) == 1) continue;
							list.Add(new Dictionary<string, object> {
								{ "DisplayName", dn },
								{ "DisplayIcon", Convert.ToString(k.GetValue("DisplayIcon") ?? "") },
								{ "InstallLocation", Convert.ToString(k.GetValue("InstallLocation") ?? "") },
								{ "UninstallString", Convert.ToString(k.GetValue("UninstallString") ?? "") }
							});
						}
					}
					catch { }
				}
			}
		}
		catch { }
	}

	// 6. 精确视觉窗口矩形（DWMWA_EXTENDED_FRAME_BOUNDS + GetWindowPlacement 工作区偏移修正）
	[StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
	[StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
	[StructLayout(LayoutKind.Sequential)]
	struct WINDOWPLACEMENT
	{
		public int length; public int flags; public int showCmd;
		public POINT ptMinPosition; public POINT ptMaxPosition; public RECT rcNormalPosition;
	}
	[StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor, Work; public uint Flags; }
	[DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT r, int cb);
	[DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr hwnd, ref WINDOWPLACEMENT wp);
	[DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
	[DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
	[DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
	[DllImport("user32.dll", CharSet = CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO mi);

	public static object ExactRect(long hv)
	{
		if (hv == 0) return new Dictionary<string, object> { { "ok", false } };
		IntPtr hwnd = new IntPtr(hv);
		bool iconic = IsIconic(hwnd);
		RECT vis = new RECT();
		bool hasVis = !iconic && DwmGetWindowAttribute(hwnd, 9, out vis, Marshal.SizeOf(typeof(RECT))) == 0;
		if (!hasVis && !iconic) GetWindowRect(hwnd, out vis);
		var wp = new WINDOWPLACEMENT { length = Marshal.SizeOf(typeof(WINDOWPLACEMENT)) };
		RECT norm = vis;
		bool maximized = false;
		if (GetWindowPlacement(hwnd, ref wp))
		{
			maximized = (wp.showCmd == 3) || ((wp.flags & 2) != 0);
			// rcNormalPosition 是相对于工作区左上角的坐标，加上 Work.Left/Top 转为屏幕坐标
			IntPtr mon = MonitorFromWindow(hwnd, 2);
			var mi = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
			int ox = 0, oy = 0;
			if (GetMonitorInfo(mon, ref mi))
			{
				ox = mi.Work.L; oy = mi.Work.T;
				if (maximized && iconic)
				{
					norm = mi.Work;
					ox = 0; oy = 0;
				}
			}
			if (!(maximized && iconic))
			{
				norm = new RECT {
					L = wp.rcNormalPosition.L + ox,
					T = wp.rcNormalPosition.T + oy,
					R = wp.rcNormalPosition.R + ox,
					B = wp.rcNormalPosition.B + oy
				};
			}
		}
		RECT best = iconic ? norm : vis;
		return new Dictionary<string, object> {
			{ "ok", true },
			{ "iconic", iconic },
			{ "maximized", maximized },
			{ "x", best.L }, { "y", best.T }, { "w", Math.Max(1, best.R - best.L) }, { "h", Math.Max(1, best.B - best.T) }
		};
	}
}
