using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

internal static class Attention
{
	private class Sink : Form
	{
		protected override CreateParams CreateParams
		{
			get
			{
				CreateParams createParams = base.CreateParams;
				createParams.ExStyle |= 134217856;
				return createParams;
			}
		}

		public Sink()
		{
			ShowInTaskbar = false;
			FormBorderStyle = FormBorderStyle.None;
			Text = "ClearDock AttentionSink";
			Width = 1;
			Height = 1;
		}

		protected override void SetVisibleCore(bool v)
		{
			base.SetVisibleCore(false);
		}

		protected override void WndProc(ref Message m)
		{
			if (shellMsg != 0 && m.Msg == (int)shellMsg)
			{
				try
				{
					OnShell(m.WParam.ToInt64() & 0xFFFF, m.LParam);
					return;
				}
				catch
				{
					return;
				}
			}
			base.WndProc(ref m);
		}
	}

	private const int HSHELL_WINDOWACTIVATED = 4;

	private const int HSHELL_REDRAW = 6;

	private const int HSHELL_HIGHBIT = 32768;

	private const int HSHELL_FLASH = 32774;

	private const int HSHELL_RUDEAPPACTIVATED = 32772;

	private static uint shellMsg;

	private static Thread ui;

	private static Sink sink;

	public static int Flashes;

	public static int Activations;

	public static string Status = "off";

	private static readonly Dictionary<long, int> lastSent = new Dictionary<long, int>();

	[DllImport("user32.dll")]
	private static extern bool RegisterShellHookWindow(IntPtr h);

	[DllImport("user32.dll")]
	private static extern bool DeregisterShellHookWindow(IntPtr h);

	[DllImport("user32.dll", CharSet = CharSet.Unicode)]
	private static extern uint RegisterWindowMessage(string s);

	public static object Start()
	{
		if (ui != null)
		{
			return Stats();
		}
		ManualResetEvent ok = new ManualResetEvent(false);
		ui = new Thread(() =>
		{
			try
			{
				shellMsg = RegisterWindowMessage("SHELLHOOK");
				sink = new Sink();
				IntPtr handle = sink.Handle;
				bool flag = shellMsg != 0 && RegisterShellHookWindow(handle);
				Status = (flag ? "on" : "failed");
				Console.Error.WriteLine(flag ? "[attn] shell hook registered (HSHELL_FLASH)" : "[attn] shell hook FAILED — app notifications will not show on the Dock");
				ok.Set();
				Application.Run();
				try
				{
					DeregisterShellHookWindow(handle);
				}
				catch
				{
				}
			}
			catch (Exception ex)
			{
				Status = "failed";
				Console.Error.WriteLine("[attn] shell hook FAILED: " + ex.Message);
				ok.Set();
			}
		})
		{
			IsBackground = true,
			Name = "attention"
		};
		ui.SetApartmentState(ApartmentState.STA);
		ui.Start();
		ok.WaitOne(3000);
		return Stats();
	}

	private static void OnShell(long code, IntPtr h)
	{
		if (h == IntPtr.Zero)
		{
			return;
		}
		switch (code)
		{
		case 32774L:
		{
			if (N.Pid(h) == (uint)Process.GetCurrentProcess().Id || (Apps.ParentPid != 0 && N.Pid(h) == Apps.ParentPid))
			{
				break;
			}
			long key = h.ToInt64();
			int tickCount = Environment.TickCount;
			Interlocked.Increment(ref Flashes);
			lock (lastSent)
			{
				int value;
				if (lastSent.TryGetValue(key, out value) && tickCount - value < 1500)
				{
					break;
				}
				if (lastSent.Count > 200)
				{
					lastSent.Clear();
				}
				lastSent[key] = tickCount;
			}
			ThreadPool.QueueUserWorkItem((object _) =>
			{
				Report("flash", h);
			});
			break;
		}
		case 4L:
		case 32772L:
			Interlocked.Increment(ref Activations);
			lock (lastSent)
			{
				lastSent.Remove(h.ToInt64());
			}
			ThreadPool.QueueUserWorkItem((object _) =>
			{
				Report("active", h);
			});
			break;
		}
	}

	private static void Report(string kind, IntPtr h)
	{
		try
		{
			if (N.IsWindow(h))
			{
				string text = Apps.ExeOfWindow(h);
				if (!string.IsNullOrEmpty(text))
				{
					bool flag = N.GetForegroundWindow() == h;
					Program.Send(new Dictionary<string, object>
					{
						{ "ev", "attn" },
						{
							"d",
							new Dictionary<string, object>
							{
								{ "kind", kind },
								{
									"h",
									h.ToInt64()
								},
								{ "exe", text },
								{
									"proc",
									Apps.Stem(text)
								},
								{ "fg", flag },
								{
									"visible",
									N.IsWindowVisible(h)
								}
							}
						}
					});
				}
			}
		}
		catch
		{
		}
	}

	public static Dictionary<string, object> Stats()
	{
		return new Dictionary<string, object>
		{
			{
				"ok",
				Status == "on"
			},
			{ "status", Status },
			{ "flashes", Flashes },
			{ "activations", Activations }
		};
	}
}
