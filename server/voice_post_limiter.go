package main

import (
	"sync"
	"time"
)

const (
	maxVoicePostsPerWindow = 20
	voicePostWindow        = time.Minute
	tooManyVoicePosts      = "too many voice messages, try again in a minute"
)

// voicePostLimiter limits how many voice posts each user creates per window, on this server node.
type voicePostLimiter struct {
	mu          sync.Mutex
	windowStart time.Time
	counts      map[string]int
}

func (l *voicePostLimiter) exceeded(userID string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.startWindow(now)
	return l.counts[userID] >= maxVoicePostsPerWindow
}

// allow counts one more voice post, unless the user has reached the limit.
func (l *voicePostLimiter) allow(userID string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.startWindow(now)
	if l.counts[userID] >= maxVoicePostsPerWindow {
		return false
	}
	l.counts[userID]++
	return true
}

func (l *voicePostLimiter) startWindow(now time.Time) {
	if l.counts == nil || now.Sub(l.windowStart) >= voicePostWindow {
		l.windowStart = now
		l.counts = map[string]int{}
	}
}
