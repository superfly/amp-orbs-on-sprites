# Publishing the Fly template image

The Fly Machine template needs a public Linux x86-64 image. Build the
`dispatcher` target from a clean checkout. It contains the provider code and
downloads the checksum-verified Amp CLI at startup. The default target is
for `./setup` and includes the CLI. Don't publish that image.

```sh
image=ghcr.io/superfly/amp-orbs-on-sprites:$(git rev-parse --short HEAD)
docker build --platform linux/amd64 --target dispatcher -t "$image" .
docker run --rm --entrypoint node "$image" start.mjs --help
```

After release approval, push that tag with package write access. On the first
release, make the package public. Check the digest without registry credentials:

```sh
docker push "$image"
DOCKER_CONFIG=$(mktemp -d) docker buildx imagetools inspect "$image"
```

Copy the full `image:tag@sha256:…` reference into `amp-orbs-on-sprites/fly.toml`
in `superfly/templates`. Test a fresh deployment before updating the template.
Rebuilding the same commit can produce another digest. Don't replace an
existing release tag or assume that a local image ID is a registry digest.
