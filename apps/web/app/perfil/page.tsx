import { profileCopy } from "../../src/profile/copy";
import { Profile } from "../../src/profile/profile";

export default function ProfilePage() {
  return (
    <>
      <h1>{profileCopy.title}</h1>
      <Profile />
    </>
  );
}
