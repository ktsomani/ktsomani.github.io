export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100svh",
        display: "grid",
        placeContent: "center",
        padding: 30,
        textAlign: "center",
      }}
    >
      <p>404 / NOT FOUND</p>
      <h1 style={{ fontSize: 48, margin: "25px 0" }}>Nothing crawled here.</h1>
      <a href="/" style={{ textDecoration: "underline", padding: 20 }}>
        Back to the home page
      </a>
    </main>
  );
}
