import packageJson from "../../../package.json";

/** Web version of /api/update/*: the site is always up to date, there is nothing to install. */
export async function GET() {
  return Response.json({ configured: false, localVersion: packageJson.version, updateAvailable: false, web: true });
}

export async function POST() {
  return Response.json({ error: "WEB_VERSION" }, { status: 400 });
}

export async function DELETE() {
  return POST();
}
