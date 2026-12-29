// Read-only bridge around Tk's cached Windows clipboard ownership.
// Compiled on demand with the Windows .NET Framework compiler.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class SpectralClipboardReader
{
    private const uint UnicodeText = 13;
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool OpenClipboard(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool CloseClipboard();
    [DllImport("user32.dll")]
    private static extern IntPtr GetClipboardOwner();
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")]
    private static extern bool IsClipboardFormatAvailable(uint format);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetClipboardData(uint format);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalLock(IntPtr handle);
    [DllImport("kernel32.dll")]
    private static extern bool GlobalUnlock(IntPtr handle);

    private static string Snapshot(uint requestingProcess)
    {
        bool opened = false;
        for (int attempt = 0; attempt < 5; ++attempt)
        {
            if (OpenClipboard(IntPtr.Zero)) { opened = true; break; }
            Thread.Sleep(20);
        }
        if (!opened) throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot open Windows clipboard");
        try
        {
            IntPtr owner = GetClipboardOwner();
            uint ownerProcess;
            // Do not request delayed-rendered data from the calling Tk process:
            // it is waiting for us and cannot service WM_RENDERFORMAT here.
            if (owner != IntPtr.Zero &&
                GetWindowThreadProcessId(owner, out ownerProcess) != 0 &&
                ownerProcess == requestingProcess) return "OWN";
            if (!IsClipboardFormatAvailable(UnicodeText)) return "NONE";
            IntPtr handle = GetClipboardData(UnicodeText);
            if (handle == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            IntPtr data = GlobalLock(handle);
            if (data == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            try
            {
                string text = Marshal.PtrToStringUni(data) ?? "";
                return "TEXT " + Convert.ToBase64String(Encoding.UTF8.GetBytes(text));
            }
            finally { GlobalUnlock(handle); }
        }
        finally { CloseClipboard(); }
    }

    public static int Main(string[] args)
    {
        try
        {
            uint process;
            if (args.Length != 1 || !UInt32.TryParse(args[0], out process) || process == 0)
                throw new ArgumentException("Expected the calling Tk process ID");
            Console.Write(Snapshot(process));
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}
