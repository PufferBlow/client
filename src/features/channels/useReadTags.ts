import { useEffect } from "react";
import { taggedHosts, useChannelTags, type ChannelTags } from "../../lib/channelTags";

/** What finds the names of the channels tagged in `text`, asking for those of other servers when it needs them. */
export function useReadTags(text: string): ChannelTags["read"] {
  const { read, want } = useChannelTags();
  const hosts = taggedHosts(text).join(" ");
  useEffect(() => {
    if (hosts) want(hosts.split(" "));
  }, [hosts, want]);
  return read;
}
