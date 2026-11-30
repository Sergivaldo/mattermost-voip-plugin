package main

import (
	"testing"
)

func TestNewVoicePostStoresFileIDWithoutAttachment(t *testing.T) {
	post := newVoicePost("user-1", "channel-1", "file-1", 12.8, []int{0, 99})

	if post.Type != voicePostType {
		t.Fatalf("post type = %q, want %q", post.Type, voicePostType)
	}
	if len(post.FileIds) != 0 {
		t.Fatalf("post has file IDs %v, want none", post.FileIds)
	}
	if got, ok := post.Props["voice_file_id"].(string); !ok || got != "file-1" {
		t.Fatalf("voice_file_id = %v, want %q", post.Props["voice_file_id"], "file-1")
	}
	if post.ChannelId != "channel-1" || post.UserId != "user-1" {
		t.Fatalf("post identity = user %q, channel %q, want user-1/channel-1", post.UserId, post.ChannelId)
	}

}
