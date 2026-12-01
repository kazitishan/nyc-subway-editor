import Editor from "@/components/Editor";
import boroughs from "@/data/boroughs.json";
import subwayMap from "@/data/map.json";
import proposed from "@/data/proposed.json";

export const metadata = {
  title: "My Map · NYC Subway Editor",
};

// My map: the user's editable copy, saved in this browser. Server shell that
// hands the bundled data to the client Editor (it starts from `baseMap` when
// nothing is saved yet).
export default function MapPage() {
  return <Editor baseMap={subwayMap} proposals={proposed} boroughs={boroughs} />;
}
