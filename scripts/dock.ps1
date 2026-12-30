# Keeps real browser windows fitted inside panels of the control room page.
# The app's server starts this and sends one tab-separated command per line:
#   open  <id> <room title> <program> <arguments>    answers: open <id> ok|failed
#   place <id> <x> <y> <width> <height>              fractions of the page; no answer unless the window is gone
#   wheel <id> <amount>
#   hide  <id>                                     until the next place
#   close <id>
# It says "gone <id>" when somebody closes a window it was keeping. When the server stops, it closes its windows and ends.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Dock {
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct Spot { public int X, Y; }
  delegate bool Each(IntPtr w, IntPtr x);
  [DllImport("user32")] static extern bool EnumWindows(Each f, IntPtr x);
  [DllImport("user32")] static extern bool EnumChildWindows(IntPtr w, Each f, IntPtr x);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32")] static extern bool GetClientRect(IntPtr w, out Rect r);
  [DllImport("user32")] static extern bool ClientToScreen(IntPtr w, ref Spot p);
  [DllImport("user32")] static extern bool IsWindow(IntPtr w);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32")] static extern bool IsZoomed(IntPtr w);
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] static extern IntPtr GetWindow(IntPtr w, uint which);
  [DllImport("user32")] static extern int GetWindowLong(IntPtr w, int i);
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32")] static extern IntPtr SetWindowLongPtr(IntPtr w, int i, IntPtr v);
  [DllImport("user32")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr w, int how);
  [DllImport("user32")] static extern int SetWindowRgn(IntPtr w, IntPtr region, bool redraw);
  [DllImport("user32")] static extern int GetWindowRgnBox(IntPtr w, out Rect r);
  [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int value, int size);
  [DllImport("gdi32")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
  [DllImport("user32")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);

  class Held {
    public IntPtr Window, Room;
    public string Title;
    public double[] Place;
    public string Last = "";
    public bool Hidden, Closed;
    /// When the page last said where the window goes.
    public int Heard;
  }
  static readonly Dictionary<string, Held> held = new Dictionary<string, Held>();
  static readonly object gate = new object();
  static readonly object opening = new object();

  static void RealPixels() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }
  static string Class(IntPtr w) { var s = new StringBuilder(64); GetClassName(w, s, 64); return s.ToString(); }
  static string Title(IntPtr w) { var s = new StringBuilder(512); GetWindowText(w, s, 512); return s.ToString(); }
  static void Say(string line) { lock (Console.Out) { Console.Out.WriteLine(line); Console.Out.Flush(); } }

  /// Ordinary browser windows, not menus or tooltips.
  static List<IntPtr> Browsers() {
    var all = new List<IntPtr>();
    EnumWindows((w, x) => {
      if (IsWindowVisible(w) && Class(w) == "Chrome_WidgetWin_1" && GetWindow(w, 4) == IntPtr.Zero
          && (GetWindowLong(w, -16) & 0x40000) != 0) all.Add(w);
      return true;
    }, IntPtr.Zero);
    return all;
  }
  static bool RunsProgram(IntPtr w, string program) {
    uint pid; GetWindowThreadProcessId(w, out pid);
    try { using (var p = Process.GetProcessById((int)pid)) return p.ProcessName.Equals(program, StringComparison.OrdinalIgnoreCase); }
    catch { return false; }
  }
  /// Where the web page is drawn inside a browser window.
  static bool Page(IntPtr window, out Rect page) {
    var best = new Rect(); long most = 0;
    EnumChildWindows(window, (w, x) => {
      Rect r;
      if (IsWindowVisible(w) && Class(w) == "Chrome_RenderWidgetHostHWND" && GetWindowRect(w, out r)) {
        long area = (long)(r.R - r.L) * (r.B - r.T);
        if (area > most) { most = area; best = r; }
      }
      return true;
    }, IntPtr.Zero);
    // After a change of tab, the browser can report the page at the window's top corner, under its own toolbar.
    // The size is still right, and the page always reaches the bottom right corner.
    Rect inside; var corner = new Spot();
    if (most > 0 && GetClientRect(window, out inside) && ClientToScreen(window, ref corner) && best.T <= corner.Y + 2) {
      int w = best.R - best.L, h = best.B - best.T;
      best.R = corner.X + inside.R; best.B = corner.Y + inside.B;
      best.L = best.R - w; best.T = best.B - h;
    }
    page = best;
    return most > 0;
  }

  static void Open(string id, string title, string program, string arguments) {
    RealPixels();
    // One at a time, so each new window goes to the right panel.
    lock (opening) {
      Held h;
      lock (gate) if (!held.TryGetValue(id, out h) || h.Closed) return;
      try {
        var before = Browsers();
        var rooms = before.FindAll(w => Title(w).StartsWith(title, StringComparison.Ordinal));
        if (rooms.Count == 0) throw new Exception("The control room window was not found");
        var front = GetForegroundWindow();
        var room = rooms.Contains(front) ? front : rooms[0];
        var name = Path.GetFileNameWithoutExtension(program);
        using (Process.Start(new ProcessStartInfo(program, arguments) { UseShellExecute = false })) { }
        var clock = Stopwatch.StartNew();
        var window = IntPtr.Zero;
        while (window == IntPtr.Zero && clock.ElapsedMilliseconds < 15000) {
          Thread.Sleep(30);
          window = Browsers().Find(w => !before.Contains(w) && RunsProgram(w, name));
        }
        if (window == IntPtr.Zero) throw new Exception("The window did not open");
        lock (gate) {
          if (h.Closed) { PostMessage(window, 0x10, IntPtr.Zero, IntPtr.Zero); return; }
          if (IsZoomed(window)) ShowWindowAsync(window, 4);
          // Owned by the room, it stays above it, and minimises and goes behind other programs with it.
          SetWindowLongPtr(window, -8, room);
          h.Room = room; h.Window = window; h.Heard = Environment.TickCount;
          Fit(h);
        }
        Say("open\t" + id + "\tok");
      } catch (Exception e) {
        lock (gate) held.Remove(id);
        Console.Error.WriteLine(e.Message);
        Say("open\t" + id + "\tfailed");
      }
    }
  }

  /// Windows paints a frame and a tinted sheet behind a window, even where the window is cut away.
  static void Backing(IntPtr w, bool on) {
    int frame = on ? 0 : 1, sheet = on ? 0 : 1;
    DwmSetWindowAttribute(w, 2, ref frame, 4);
    DwmSetWindowAttribute(w, 38, ref sheet, 4);
  }

  static void Fit(Held h) {
    if (h.Window == IntPtr.Zero || h.Place == null || h.Hidden || IsIconic(h.Room)) return;
    Rect room, all, page;
    if (!Page(h.Room, out room) || !GetWindowRect(h.Window, out all) || !Page(h.Window, out page)) return;
    double width = room.R - room.L, height = room.B - room.T;
    int x = room.L + (int)Math.Round(h.Place[0] * width), y = room.T + (int)Math.Round(h.Place[1] * height);
    int w = (int)Math.Round(h.Place[2] * width), t = (int)Math.Round(h.Place[3] * height);
    // The browser's own title bar and borders stay outside the panel and are cut away.
    int side = Math.Max(page.L - all.L, 0), top = Math.Max(page.T - all.T, 0);
    var now = x + " " + y + " " + w + " " + t + " " + side + " " + top;
    if (now != h.Last || all.L != x - side || all.T != y - top) {
      h.Last = now;
      SetWindowPos(h.Window, IntPtr.Zero, x - side, y - top, w + 2 * side, t + top + side, 0x4000 | 0x200 | 0x10 | 0x4);
    }
    Backing(h.Window, false);
    // The browser forgets this shape whenever its window changes size, so look every time.
    Rect cut;
    if (GetWindowRgnBox(h.Window, out cut) == 0 || cut.L != side || cut.T != top || cut.R != side + w || cut.B != top + t)
      SetWindowRgn(h.Window, CreateRectRgn(side, top, side + w, top + t), true);
  }

  static void Close(string id) {
    Held h;
    if (!held.TryGetValue(id, out h)) return;
    h.Closed = true;
    held.Remove(id);
    if (h.Window == IntPtr.Zero || !IsWindow(h.Window)) return;
    // Whole again, in case the site asks "Leave this page?".
    SetWindowRgn(h.Window, IntPtr.Zero, true);
    Backing(h.Window, true);
    if (h.Hidden) ShowWindowAsync(h.Window, 8);
    PostMessage(h.Window, 0x10, IntPtr.Zero, IntPtr.Zero);
  }

  static void Watch(object nothing) {
    RealPixels();
    while (true) {
      Thread.Sleep(200);
      lock (gate) {
        foreach (var id in new List<string>(held.Keys)) {
          var h = held[id];
          if (h.Window == IntPtr.Zero) continue;
          if (!IsWindow(h.Window)) { held.Remove(id); Say("gone\t" + id); continue; }
          // Another tab is showing in the room's window.
          // Or the page has gone quiet, because it is out of sight or was left. It speaks every 1.5 seconds.
          bool away = !Title(h.Room).StartsWith(h.Title, StringComparison.Ordinal) || Environment.TickCount - h.Heard > 5000;
          if (away != h.Hidden) { h.Hidden = away; ShowWindowAsync(h.Window, away ? 0 : 8); }
          Fit(h);
        }
      }
    }
  }

  static double Number(string s) { return double.Parse(s, CultureInfo.InvariantCulture); }

  public static void Run() {
    RealPixels();
    new Thread(Watch) { IsBackground = true }.Start();
    var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    string line;
    while ((line = input.ReadLine()) != null) {
      var c = line.Split('\t');
      try {
        if (c[0] == "open") {
          lock (gate) { Close(c[1]); held[c[1]] = new Held { Title = c[2] }; }
          new Thread(() => Open(c[1], c[2], c[3], c[4])) { IsBackground = true }.Start();
          continue;
        }
        lock (gate) {
          Held h;
          if (!held.TryGetValue(c[1], out h)) continue;
          if (c[0] == "place") { h.Place = new[] { Number(c[2]), Number(c[3]), Number(c[4]), Number(c[5]) }; h.Heard = Environment.TickCount; Fit(h); }
          if (c[0] == "hide") h.Heard = Environment.TickCount - 60000;
          if (c[0] == "close") Close(c[1]);
          Rect p;
          if (c[0] == "wheel" && h.Window != IntPtr.Zero && Page(h.Window, out p)) {
            int x = (p.L + p.R) / 2, y = (p.T + p.B) / 2;
            PostMessage(h.Window, 0x20A, new IntPtr((int)Number(c[2]) << 16), new IntPtr((y << 16) | (x & 0xFFFF)));
          }
        }
      } catch (Exception e) { Console.Error.WriteLine(e.Message); }
    }
    lock (gate) foreach (var id in new List<string>(held.Keys)) Close(id);
  }
}
'@
[Dock]::Run()
