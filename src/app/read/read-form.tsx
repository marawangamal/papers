"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Anchor,
  Button,
  Container,
  Group,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { IconArrowRight, IconLink, IconPaperclip } from "@tabler/icons-react";
import { ColorSchemeToggle } from "@/components/color-scheme-toggle";

function getPaperId(value: string) {
  const url = URL.parse(value.trim());
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    !["arxiv.org", "www.arxiv.org"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  )
    return;
  return url.pathname.match(
    /^\/(?:abs|pdf|html)\/((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v[1-9]\d*)?)(?:\.pdf)?\/?$/,
  )?.[1];
}

export default function ReadForm() {
  const [paper, setPaper] = useState<string>();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState(false);
  if (paper)
    return (
      <iframe
        title={`Paper reader for arXiv ${paper}`}
        src="/reader/web/viewer.html"
        data-paper={paper}
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          border: 0,
        }}
        allowFullScreen
      />
    );
  return (
    <Container size="lg" py="md">
      <Group justify="space-between">
        <Anchor component={Link} href="/" c="inherit" underline="never">
          <Group gap="xs">
            <IconPaperclip size={28} stroke={1.5} />
            <Text fw={700} size="xl">
              Papers
            </Text>
          </Group>
        </Anchor>
        <ColorSchemeToggle />
      </Group>
      <Container size={560} mt="20vh" p={0}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const paper = getPaperId(
              String(new FormData(event.currentTarget).get("url")),
            );
            if (!paper) return setError(true);
            setPaper(paper);
          }}
        >
          <Stack gap="lg">
            <div>
              <Title order={1} mb="xs">
                Read an arXiv paper
              </Title>
              <Text c="dimmed">
                Choose a reading theme and change supported fonts while keeping
                the original page layout.
              </Text>
            </div>
            <TextInput
              name="url"
              disabled={!ready}
              label="arXiv link"
              placeholder="https://arxiv.org/pdf/2106.04619"
              leftSection={<IconLink size={18} />}
              size="md"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={() => setError(false)}
              error={error && "Paste an arXiv abstract, PDF or HTML link."}
            />
            <Button
              disabled={!ready}
              type="submit"
              size="md"
              rightSection={<IconArrowRight size={18} />}
            >
              Open paper
            </Button>
          </Stack>
        </form>
      </Container>
    </Container>
  );
}
