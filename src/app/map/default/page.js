import Editor from "@/components/Editor";
import boroughs from "@/data/boroughs.json";
import subwayMap from "@/data/map.json";
import proposed from "@/data/proposed.json";

export const metadata = {
  title: "Default Map · NYC Subway Editor",
};

// The default map (map.json), read-only. Proposed lines can be switched on to
// preview them; "Edit a copy" copies what's on screen into My map.
export default function DefaultMapPage() {
  return <Editor source="default" baseMap={subwayMap} proposals={proposed} boroughs={boroughs} />;
}
