import "./globals.css";
export const metadata = { title: "Aqderi", description: "Attendance management by Kryptonia Tech Ltd" };
export const viewport = { width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer>Powered by Kryptonia Tech Ltd</footer>
      </body>
    </html>
  );
}
