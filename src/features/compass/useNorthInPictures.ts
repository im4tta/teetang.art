import { useState } from "react";
import { readNorthInPictures, writeNorthInPictures } from "./north";

export function useNorthInPictures(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readNorthInPictures);
  return [
    on,
    (next) => {
      setOn(next);
      writeNorthInPictures(next);
    },
  ];
}
