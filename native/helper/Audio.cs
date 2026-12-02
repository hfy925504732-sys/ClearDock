using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

internal static class Audio
{
	private static readonly object L = new object();

	private static IMMDeviceEnumerator en;

	private static string curId;

	private static IAudioEndpointVolume curVol;

	private static IAudioMeterInformation curMeter;

	private static Guid ctx = Guid.Empty;

	private static int meterRetryAt = -100000;

	private static bool meterLogged;

	private static int defCheckAt = -100000;

	private static Guid IID_Vol = typeof(IAudioEndpointVolume).GUID;

	private static Guid IID_Meter = typeof(IAudioMeterInformation).GUID;

	private static N.PROPERTYKEY PKEY_FriendlyName = new N.PROPERTYKEY
	{
		fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),
		pid = 14
	};

	private static N.PROPERTYKEY PKEY_DeviceDesc = new N.PROPERTYKEY
	{
		fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),
		pid = 2
	};

	public static string LastDevErr = "";

	private static readonly Dictionary<string, int[]> logSeen = new Dictionary<string, int[]>();

	private static readonly BlockingCollection<Action> q = new BlockingCollection<Action>();

	private static Thread worker;

	private static readonly object WL = new object();

	private static int peakPending;

	private static float lastPeak;

	private static IMMDeviceEnumerator En()
	{
		if (en == null)
		{
			en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
		}
		return en;
	}

	private static string DefaultId()
	{
		IntPtr device;
		if (En().GetDefaultAudioEndpoint(0, 1, out device) != 0 || device == IntPtr.Zero)
		{
			return null;
		}
		using (IMMDevice iMMDevice = IMMDevice.Wrap(device))
		{
			string id;
			iMMDevice.GetId(out id);
			return id;
		}
	}

	private static bool Bind()
	{
		string text = DefaultId();
		if (text == null)
		{
			curId = null;
			curVol = null;
			curMeter = null;
			return false;
		}
		if (text == curId && curVol != null)
		{
			return true;
		}
		IntPtr device;
		if (En().GetDevice(text, out device) != 0 || device == IntPtr.Zero)
		{
			return false;
		}
		using (IMMDevice iMMDevice = IMMDevice.Wrap(device))
		{
			object iface;
			curVol = ((iMMDevice.Activate(ref IID_Vol, 23, IntPtr.Zero, out iface) == 0) ? ((IAudioEndpointVolume)iface) : null);
			curMeter = ((iMMDevice.Activate(ref IID_Meter, 23, IntPtr.Zero, out iface) == 0) ? ((IAudioMeterInformation)iface) : null);
		}
		curId = text;
		if (curVol == null)
		{
			return curMeter != null;
		}
		return true;
	}

	private static string Prop(IMMDevice d, N.PROPERTYKEY key)
	{
		IPropertyStore store;
		if (d.OpenPropertyStore(0, out store) != 0 || store == null)
		{
			return "";
		}
		try
		{
			N.PROPVARIANT value;
			if (store.GetValue(ref key, out value) != 0)
			{
				return "";
			}
			string text = ((value.vt == 31) ? Marshal.PtrToStringUni(value.p) : "");
			N.PropVariantClear(ref value);
			if (text == null)
			{
				text = "";
			}
			return text;
		}
		finally
		{
			Marshal.ReleaseComObject(store);
		}
	}

	private static Dictionary<string, object> StateImpl()
	{
		lock (L)
		{
			try
			{
				if (!Bind())
				{
					return new Dictionary<string, object> { { "ok", false } };
				}
				float level;
				curVol.GetMasterVolumeLevelScalar(out level);
				bool mute;
				curVol.GetMute(out mute);
				return new Dictionary<string, object>
				{
					{ "ok", true },
					{
						"level",
						(int)Math.Round(level * 100f)
					},
					{ "muted", mute },
					{ "id", curId }
				};
			}
			catch (Exception ex)
			{
				Log("state: " + ex.Message);
				curVol = null;
				curMeter = null;
				curId = null;
				en = null;
				return new Dictionary<string, object>
				{
					{ "ok", false },
					{ "err", ex.Message }
				};
			}
		}
	}

	private static Dictionary<string, object> SetImpl(int level)
	{
		lock (L)
		{
			try
			{
				if (Bind())
				{
					level = Math.Max(0, Math.Min(100, level));
					curVol.SetMasterVolumeLevelScalar((float)level / 100f, ref ctx);
					if (level > 0)
					{
						bool mute;
						curVol.GetMute(out mute);
						if (mute)
						{
							curVol.SetMute(false, ref ctx);
						}
					}
				}
			}
			catch
			{
				curVol = null;
			}
		}
		return StateImpl();
	}

	private static Dictionary<string, object> MuteImpl(object want)
	{
		lock (L)
		{
			try
			{
				if (Bind())
				{
					bool mute;
					curVol.GetMute(out mute);
					bool mute2 = ((want is bool) ? ((bool)want) : (!mute));
					curVol.SetMute(mute2, ref ctx);
				}
			}
			catch
			{
				curVol = null;
			}
		}
		return StateImpl();
	}

	private static float PeakImpl()
	{
		lock (L)
		{
			try
			{
				if (Environment.TickCount - defCheckAt > 1000)
				{
					defCheckAt = Environment.TickCount;
					if (DefaultId() != curId)
					{
						if (curId != null)
						{
							Log("default render endpoint changed → rebinding meter");
						}
						curId = null;
						curVol = null;
						curMeter = null;
						meterRetryAt = -100000;
					}
				}
				if (curMeter == null)
				{
					if (Environment.TickCount - meterRetryAt < 2000)
					{
						return 0f;
					}
					meterRetryAt = Environment.TickCount;
					curId = null;
					curVol = null;
					if (!Bind() || curMeter == null)
					{
						if (!meterLogged)
						{
							meterLogged = true;
							Log("meter unavailable (default endpoint " + (curId ?? "none") + ")");
						}
						return 0f;
					}
					meterLogged = false;
					Log("meter bound to " + curId);
				}
				float peak;
				return (curMeter.GetPeakValue(out peak) == 0) ? peak : 0f;
			}
			catch (Exception ex)
			{
				Log("peak: " + ex.GetType().Name + " 0x" + Marshal.GetHRForException(ex).ToString("X8") + " " + ex.Message + " [thread " + Thread.CurrentThread.Name + "/" + Thread.CurrentThread.GetApartmentState().ToString() + "]");
				curMeter = null;
				curVol = null;
				curId = null;
				en = null;
				meterRetryAt = Environment.TickCount;
				return 0f;
			}
		}
	}

	private static void Log(string m)
	{
		try
		{
			string key = ((m.Length > 120) ? m.Substring(0, 120) : m);
			int tickCount = Environment.TickCount;
			lock (logSeen)
			{
				int[] value;
				if (logSeen.TryGetValue(key, out value) && tickCount - value[0] < 30000)
				{
					value[1]++;
					return;
				}
				int num = ((value != null) ? value[1] : 0);
				logSeen[key] = new int[2] { tickCount, 0 };
				if (logSeen.Count > 200)
				{
					logSeen.Clear();
				}
				if (num > 0)
				{
					m = m + " (repeated " + num + "x in the last 30 s)";
				}
			}
			Console.Error.WriteLine("[audio] " + m);
			Console.Error.Flush();
		}
		catch
		{
		}
	}

	private static T Run<T>(Func<T> f, T fallback, int timeoutMs)
	{
		lock (WL)
		{
			if (worker == null)
			{
				worker = new Thread(() =>
				{
					foreach (Action item in q.GetConsumingEnumerable())
					{
						try
						{
							item();
						}
						catch (Exception ex)
						{
							Log("worker: " + ex.Message);
						}
					}
				})
				{
					IsBackground = true,
					Name = "audio-mta"
				};
				worker.SetApartmentState(ApartmentState.MTA);
				worker.Start();
			}
		}
		if (Thread.CurrentThread == worker)
		{
			return f();
		}
		T res = fallback;
		ManualResetEventSlim done = new ManualResetEventSlim(false);
		q.Add(() =>
		{
			try
			{
				res = f();
			}
			catch (Exception ex)
			{
				Log(ex.GetType().Name + ": " + ex.Message);
			}
			finally
			{
				done.Set();
			}
		});
		if (!done.Wait(timeoutMs))
		{
			Log("audio call timed out after " + timeoutMs + " ms");
			return fallback;
		}
		return res;
	}

	private static Dictionary<string, object> Fail()
	{
		return new Dictionary<string, object>
		{
			{ "ok", false },
			{ "err", "timeout" }
		};
	}

	public static Dictionary<string, object> State()
	{
		return Run(StateImpl, Fail(), 4000);
	}

	public static Dictionary<string, object> Set(int level)
	{
		return Run(() => SetImpl(level), Fail(), 4000);
	}

	public static Dictionary<string, object> Mute(object want)
	{
		return Run(() => MuteImpl(want), Fail(), 4000);
	}

	public static float Peak()
	{
		if (Interlocked.CompareExchange(ref peakPending, 1, 0) != 0)
		{
			return lastPeak;
		}
		return Run(() =>
		{
			try
			{
				lastPeak = PeakImpl();
				return lastPeak;
			}
			finally
			{
				peakPending = 0;
			}
		}, 0f, 500);
	}

	public static List<Dictionary<string, object>> Devices()
	{
		return Run(DevicesImpl, new List<Dictionary<string, object>>(), 7000);
	}

	public static Dictionary<string, object> Diag()
	{
		return Run(DiagImpl, Fail(), 8000);
	}

	public static Dictionary<string, object> SetDefault(string id)
	{
		return Run(() => SetDefaultImpl(id), Fail(), 6000);
	}

	private static List<Dictionary<string, object>> DevicesImpl()
	{
		for (int i = 0; i < 2; i++)
		{
			List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
			lock (L)
			{
				try
				{
					string text = null;
					try
					{
						text = DefaultId();
					}
					catch (Exception ex)
					{
						Log("DefaultId: " + ex.Message);
					}
					IMMDeviceCollection devices;
					int num = En().EnumAudioEndpoints(0, 1, out devices);
					bool flag = false;
					if (num == 0 && devices != null)
					{
						goto IL_00c5;
					}
					Log("EnumAudioEndpoints(ACTIVE) hr=0x" + num.ToString("X8"));
					num = En().EnumAudioEndpoints(0, 15, out devices);
					flag = true;
					if (num == 0 && devices != null)
					{
						goto IL_00c5;
					}
					LastDevErr = "EnumAudioEndpoints hr=0x" + num.ToString("X8");
					Log(LastDevErr);
					en = null;
					goto end_IL_001d;
					IL_00c5:
					int count;
					devices.GetCount(out count);
					for (int j = 0; j < count; j++)
					{
						IntPtr device;
						if (devices.Item(j, out device) != 0 || device == IntPtr.Zero)
						{
							continue;
						}
						IMMDevice iMMDevice = IMMDevice.Wrap(device);
						try
						{
							if (!flag)
							{
								goto IL_0119;
							}
							int st;
							iMMDevice.GetState(out st);
							if (st == 1)
							{
								goto IL_0119;
							}
							goto end_IL_0101;
							IL_0119:
							string id;
							iMMDevice.GetId(out id);
							string text2 = "";
							string text3 = "";
							try
							{
								text2 = Prop(iMMDevice, PKEY_FriendlyName);
							}
							catch (Exception ex2)
							{
								Log("FriendlyName: " + ex2.Message);
							}
							try
							{
								text3 = Prop(iMMDevice, PKEY_DeviceDesc);
							}
							catch
							{
							}
							if (text2.Length == 0 && text3.Length == 0)
							{
								text2 = "输出设备 " + (j + 1);
							}
							list.Add(new Dictionary<string, object>
							{
								{ "id", id },
								{
									"name",
									(text2.Length > 0) ? text2 : text3
								},
								{ "desc", text3 },
								{
									"def",
									id == text
								}
							});
							end_IL_0101:;
						}
						catch (Exception ex3)
						{
							Log("device " + j + ": " + ex3.Message);
						}
						finally
						{
							iMMDevice.Dispose();
						}
					}
					Marshal.ReleaseComObject(devices);
					LastDevErr = ((count == 0) ? "no active render endpoints" : "");
					return list;
					end_IL_001d:;
				}
				catch (Exception ex4)
				{
					LastDevErr = ex4.GetType().Name + ": " + ex4.Message;
					Log("Devices: " + LastDevErr);
					en = null;
					curVol = null;
					curMeter = null;
					curId = null;
				}
			}
		}
		return new List<Dictionary<string, object>>();
	}

	private static Dictionary<string, object> DiagImpl()
	{
		Dictionary<string, object> value = StateImpl();
		List<Dictionary<string, object>> value2 = DevicesImpl();
		bool flag;
		lock (L)
		{
			flag = curMeter != null;
		}
		float num = PeakImpl();
		return new Dictionary<string, object>
		{
			{ "state", value },
			{ "devices", value2 },
			{ "devErr", LastDevErr },
			{ "meter", flag },
			{
				"peak",
				Math.Round(num, 3)
			},
			{
				"apartment",
				Thread.CurrentThread.GetApartmentState().ToString() + "/" + Thread.CurrentThread.Name
			}
		};
	}

	private static Dictionary<string, object> SetDefaultImpl(string id)
	{
		bool flag = false;
		try
		{
			IPolicyConfig policyConfig = (IPolicyConfig)new CPolicyConfigClient();
			int num = policyConfig.SetDefaultEndpoint(id, 0);
			int num2 = policyConfig.SetDefaultEndpoint(id, 1);
			policyConfig.SetDefaultEndpoint(id, 2);
			Marshal.ReleaseComObject(policyConfig);
			flag = num == 0 && num2 == 0;
		}
		catch
		{
		}
		lock (L)
		{
			curId = null;
			curVol = null;
			curMeter = null;
		}
		string text = null;
		lock (L)
		{
			try
			{
				text = DefaultId();
			}
			catch
			{
			}
		}
		return new Dictionary<string, object>
		{
			{
				"ok",
				flag && text == id
			},
			{ "def", text }
		};
	}
}
