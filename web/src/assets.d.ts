/** Images are bundled into app.js as data URLs, so they also work offline. */
declare module "*.webp" {
  const url: string;
  export default url;
}
