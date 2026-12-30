package main

import (
	"errors"
	"net/http"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const (
	voiceFileLockPrefix  = "voice_file:"
	voiceFileLockSeconds = 60
)

// requestError is a failure to report to the client with its HTTP status.
type requestError struct {
	status  int
	message string
}

type createVoicePostRequest struct {
	ChannelID string   `json:"channel_id"`
	RootID    string   `json:"root_id,omitempty"`
	FileIDs   []string `json:"file_ids"`
	Duration  float64  `json:"duration"`
	Waveform  []int    `json:"waveform"`
	// Quote is checked when the post is created, together with the quotes of text replies.
	Quote *voiceQuote `json:"quote,omitempty"`
}

func (r createVoicePostRequest) validate() error {
	if r.ChannelID == "" || len(r.FileIDs) != 1 || r.FileIDs[0] == "" {
		return errors.New("channel_id and exactly one file_id are required")
	}
	return r.audio().validate()
}

func (r createVoicePostRequest) validateRoot(api plugin.API) error {
	if r.RootID == "" {
		return nil
	}
	// GetPost does not return deleted posts.
	root, appErr := api.GetPost(r.RootID)
	if appErr != nil || root == nil || root.ChannelId != r.ChannelID || root.RootId != "" {
		return errors.New("root_id must be a thread root in the same channel")
	}
	return nil
}

func (r createVoicePostRequest) audio() voiceAudio {
	return voiceAudio{FileID: r.FileIDs[0], Duration: r.Duration, Waveform: r.Waveform}
}

func newVoicePost(userID string, input createVoicePostRequest) *model.Post {
	audio := input.audio()
	post := &model.Post{
		UserId: userID, ChannelId: input.ChannelID, RootId: input.RootID, Message: "", Type: voicePostType,
		FileIds: []string{audio.FileID}, Props: audio.props(),
	}
	if input.Quote != nil {
		input.Quote.addTo(post)
	}
	return post
}

// createVoicePost publishes the audio, or returns the post already created for it when the
// client is retrying a request whose response was lost.
func (p *Plugin) createVoicePost(userID string, input createVoicePostRequest) (post *model.Post, created bool, reqErr *requestError) {
	if err := input.validate(); err != nil {
		return nil, false, &requestError{http.StatusBadRequest, err.Error()}
	}
	if !p.API.HasPermissionToChannel(userID, input.ChannelID, model.PermissionCreatePost) {
		return nil, false, &requestError{http.StatusForbidden, "user does not have permission to post in this channel"}
	}
	if reqErr := p.checkChannelAcceptsPosts(input.ChannelID); reqErr != nil {
		return nil, false, reqErr
	}

	fileID := input.FileIDs[0]
	fileInfo, reqErr := p.getVoiceFile(fileID)
	if reqErr != nil {
		return nil, false, reqErr
	}
	errFileNotAllowed := &requestError{http.StatusForbidden, "file cannot be used for this voice post"}
	if fileInfo.CreatorId != userID || fileInfo.ChannelId != input.ChannelID {
		return nil, false, errFileNotAllowed
	}
	if fileInfo.PostId != "" {
		if existing := p.findVoicePost(fileInfo.PostId, userID, input); existing != nil {
			return existing, false, nil
		}
		return nil, false, errFileNotAllowed
	}
	if err := input.validateRoot(p.API); err != nil {
		return nil, false, &requestError{http.StatusBadRequest, err.Error()}
	}
	if p.limiter.exceeded(userID, time.Now()) {
		return nil, false, &requestError{http.StatusTooManyRequests, tooManyVoicePosts}
	}

	// The lock only covers the time until Mattermost links the file to the post.
	lockKey := voiceFileLockPrefix + fileID
	locked, appErr := p.API.KVSetWithOptions(lockKey, []byte(userID), model.PluginKVSetOptions{Atomic: true, ExpireInSeconds: voiceFileLockSeconds})
	if appErr != nil {
		return nil, false, &requestError{http.StatusInternalServerError, "could not verify audio file state"}
	}
	if !locked {
		return nil, false, &requestError{http.StatusConflict, "this audio is already being sent"}
	}

	post, appErr = p.API.CreatePost(newVoicePost(userID, input))
	if appErr != nil {
		if delErr := p.API.KVDelete(lockKey); delErr != nil {
			p.API.LogWarn("failed to release voice file lock after post creation error", "error", delErr.Error())
		}
		return nil, false, &requestError{http.StatusForbidden, "Mattermost rejected the voice post"}
	}
	return post, true, nil
}

func (p *Plugin) findVoicePost(postID, userID string, input createVoicePostRequest) *model.Post {
	post, appErr := p.API.GetPost(postID)
	if appErr != nil || post == nil || post.Type != voicePostType || post.UserId != userID ||
		post.ChannelId != input.ChannelID || post.RootId != input.RootID {
		return nil
	}
	return post
}

// checkChannelAcceptsPosts repeats the checks that Mattermost makes for posts sent by users
// but not for the ones created by plugins.
func (p *Plugin) checkChannelAcceptsPosts(channelID string) *requestError {
	channel, appErr := p.API.GetChannel(channelID)
	if appErr != nil || channel == nil {
		return &requestError{http.StatusBadRequest, "channel not found"}
	}
	if channel.DeleteAt != 0 {
		return &requestError{http.StatusBadRequest, "cannot post in an archived channel"}
	}
	if !channel.IsGroupOrDirect() {
		return nil
	}
	restriction := p.API.GetConfig().TeamSettings.RestrictDirectMessage
	if restriction == nil || *restriction != model.DirectMessageTeam {
		return nil
	}

	hasCommonTeam, appErr := p.membersHaveCommonTeam(channelID)
	if appErr != nil {
		return &requestError{http.StatusInternalServerError, "could not verify channel members"}
	}
	if !hasCommonTeam {
		return &requestError{http.StatusBadRequest, "cannot post to users who share no team with you"}
	}
	return nil
}

func (p *Plugin) membersHaveCommonTeam(channelID string) (bool, *model.AppError) {
	users, appErr := p.API.GetUsersInChannel(channelID, model.ChannelSortByUsername, 0, model.ChannelGroupMaxUsers)
	if appErr != nil {
		return false, appErr
	}

	members := 0
	membersByTeam := map[string]int{}
	for _, user := range users {
		if user.IsBot || user.DeleteAt != 0 {
			continue
		}
		teams, appErr := p.API.GetTeamsForUser(user.Id)
		if appErr != nil {
			return false, appErr
		}
		members++
		for _, team := range teams {
			membersByTeam[team.Id]++
		}
	}
	for _, count := range membersByTeam {
		if count == members {
			return true, nil
		}
	}
	return false, nil
}
