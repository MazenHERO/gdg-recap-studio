using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class Launcher
{
    private const int Port = 48182;
    private const string Address = "http://127.0.0.1:48182/";
    private static readonly Dictionary<string, Asset> Assets = new Dictionary<string, Asset>();

    [STAThread]
    private static void Main(string[] args)
    {
        bool headless = Array.IndexOf(args, "--serve") >= 0;
        if (!headless)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
        }

        bool firstInstance;
        using (var instance = new Mutex(true, @"Local\GDGRecapStudio", out firstInstance))
        {
            if (!firstInstance)
            {
                if (!headless) OpenStudio();
                return;
            }

            var listener = new TcpListener(IPAddress.Loopback, Port);
            listener.ExclusiveAddressUse = true;
            try
            {
                LoadAssets();
                listener.Start();
                new Thread(() => Listen(listener)) { IsBackground = true }.Start();
                if (headless)
                    Thread.Sleep(Timeout.Infinite);
                else
                {
                    using (var window = CreateWindow())
                    {
                        window.Shown += (sender, eventArgs) => OpenStudio();
                        Application.Run(window);
                    }
                }
            }
            catch (SocketException)
            {
                if (!headless) MessageBox.Show(
                    "GDG Recap Studio could not start. Another program is using port 48182.",
                    "GDG Recap Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Environment.ExitCode = 1;
            }
            finally { listener.Stop(); }
        }
    }

    private static void LoadAssets()
    {
        AddAsset("index.html", "text/html; charset=utf-8");
        AddAsset("studio.css", "text/css; charset=utf-8");
        AddAsset("studio.mjs", "text/javascript; charset=utf-8");
        AddAsset("selection.mjs", "text/javascript; charset=utf-8");
        AddAsset("gdg-mark.png", "image/png");
        Assets["/"] = Assets["/index.html"];
        Assets["/favicon.ico"] = Assets["/gdg-mark.png"];
        Assets["/api/status"] = new Asset("application/json", Encoding.UTF8.GetBytes("{\"shared\":false,\"ai\":false}"));
    }

    private static void AddAsset(string name, string type)
    {
        using (var file = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var content = new MemoryStream())
        {
            file.CopyTo(content);
            Assets["/" + name] = new Asset(type, content.ToArray());
        }
    }

    private static Form CreateWindow()
    {
        var window = new Form {
            Text = "GDG Recap Studio", ClientSize = new System.Drawing.Size(390, 160),
            MinimumSize = new System.Drawing.Size(360, 190), StartPosition = FormStartPosition.CenterScreen,
            BackColor = System.Drawing.Color.White, Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath)
        };
        var help = new Label {
            Text = "The studio runs in your browser. Keep this window open while editing.",
            Left = 24, Top = 24, Width = 330, Height = 49,
            Font = new System.Drawing.Font("Segoe UI", 11)
        };
        var open = new Button {
            Text = "Open Recap Studio", Left = 24, Top = 89, Width = 190, Height = 40,
            Font = new System.Drawing.Font("Segoe UI", 10),
            BackColor = System.Drawing.Color.FromArgb(25, 103, 210), ForeColor = System.Drawing.Color.White,
            FlatStyle = FlatStyle.Flat
        };
        open.Click += (sender, eventArgs) => OpenStudio();
        window.Controls.Add(help);
        window.Controls.Add(open);
        return window;
    }

    private static void OpenStudio()
    {
        try { Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception)
        {
            MessageBox.Show("Open " + Address + " in your browser.", "GDG Recap Studio");
        }
    }

    private static void Listen(TcpListener listener)
    {
        while (true)
        {
            TcpClient client;
            try { client = listener.AcceptTcpClient(); }
            catch (SocketException) { return; }
            catch (ObjectDisposedException) { return; }
            ThreadPool.QueueUserWorkItem(_ => Respond(client));
        }
    }

    private static void Respond(TcpClient client)
    {
        using (client)
        {
            client.ReceiveTimeout = 2500;
            client.SendTimeout = 2500;
            try
            {
                using (var stream = client.GetStream())
                {
                    string header = ReadHeader(stream);
                    if (header == null) return;
                    string[] lines = header.Split(new[] { "\r\n" }, StringSplitOptions.None);
                    string[] request = lines[0].Split(' ');
                    bool validHost = Array.Exists(lines, line => line.Equals("Host: 127.0.0.1:" + Port, StringComparison.OrdinalIgnoreCase));
                    Asset asset = null;
                    bool valid = request.Length == 3 && (request[0] == "GET" || request[0] == "HEAD") && validHost;
                    if (valid) Assets.TryGetValue(request[1].Split('?')[0], out asset);
                    string status = !valid ? "400 Bad Request" : asset == null ? "404 Not Found" : "200 OK";
                    string type = asset == null ? "text/plain" : asset.Type;
                    int length = asset == null ? 0 : asset.Bytes.Length;
                    byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: " + type +
                        "\r\nContent-Length: " + length + "\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n\r\n");
                    stream.Write(response, 0, response.Length);
                    if (asset != null && request[0] == "GET") stream.Write(asset.Bytes, 0, length);
                }
            }
            catch (IOException) { }
            catch (SocketException) { }
        }
    }

    private static string ReadHeader(Stream stream)
    {
        var buffer = new byte[8192];
        int length = 0;
        while (length < buffer.Length)
        {
            int next = stream.ReadByte();
            if (next == -1) return null;
            buffer[length++] = (byte)next;
            if (length >= 4 && buffer[length - 4] == 13 && buffer[length - 3] == 10 &&
                buffer[length - 2] == 13 && buffer[length - 1] == 10)
                return Encoding.ASCII.GetString(buffer, 0, length);
        }
        return null;
    }

    private sealed class Asset
    {
        public readonly string Type;
        public readonly byte[] Bytes;
        public Asset(string type, byte[] bytes) { Type = type; Bytes = bytes; }
    }
}
