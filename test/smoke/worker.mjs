// Smoke test of the published package on workerd, the runtime of Cloudflare Workers, which has no
// file system: the official example and the same example signed are data modules embedded by
// workerd.capnp.
import p7m from 'example.p7m';
import xml from 'example.xml';
import { smoke } from './smoke.js';

export default {
  test() {
    console.log(smoke(new Uint8Array(xml), new Uint8Array(p7m)));
  },
};
