// /proyectos — the developments now live IN the property search (Roland, meeting 2026-12-02: "there
// should be a development type so people can see all the developments … search by projects, view
// them on the map, and each project has its own listing"). The old separate hub page is gone; this
// address keeps working (ads, shared links) and opens the search with Type = New developments.
import { permanentRedirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function Page() {
  permanentRedirect('/propiedades?type=proyectos');
}
