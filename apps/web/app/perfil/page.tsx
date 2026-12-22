import { profileCopy } from "../../src/profile/copy";
import { Profile } from "../../src/profile/profile";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(profileCopy.title);

export default function ProfilePage() {
  return (
    <>
      <h1>{profileCopy.title}</h1>
      <Profile />
    </>
  );
}
